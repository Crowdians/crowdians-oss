"""Fetch public OAuth client metadata without following redirects or re-resolving DNS."""

import asyncio
import ipaddress
import json
import re
import socket
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from urllib.parse import unquote, urlsplit

import httpx

MAX_BYTES = 32768
_fetch_slots = asyncio.Semaphore(16)
_DNS_WORKERS = 16
_dns_slots = asyncio.Semaphore(_DNS_WORKERS)
_dns_pool = ThreadPoolExecutor(max_workers=_DNS_WORKERS, thread_name_prefix="cimd-dns")
_LOOPBACK = re.compile(r"http://127[.]0[.]0[.]1(?::([1-9][0-9]{0,4}))?(/.+)")


class MetadataUnavailable(Exception):
    """A transient fetch failure, distinct from invalid client metadata."""


def loopback_path(uri: str) -> str | None:
    match = _LOOPBACK.fullmatch(uri)
    if not match or int(match[1] or 80) > 65535:
        return None
    try:
        public_host("https://loopback.invalid" + match[2])
    except (ValueError, httpx.InvalidURL):
        return None
    return match[2]


DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z][a-z0-9-]{0,62}")


def public_host(url: str) -> str:
    if not re.fullmatch(r"https://[!-~]{1,2039}", url) or any(c in url for c in "#?\\"):
        raise ValueError
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if (
        not DOMAIN.fullmatch(host)
        or len(host) > 253
        or parsed.netloc not in (host, host + ":443")
        or not parsed.path.strip("/")
        or any(unquote(part) in (".", "..") for part in parsed.path.split("/"))
        or re.search(r"%(?![0-9a-fA-F]{2})", parsed.path)
        or httpx.URL(url).raw_path != parsed.path.encode()
    ):
        raise ValueError
    return host


async def resolve(host: str) -> str:
    if _dns_slots.locked():
        raise MetadataUnavailable
    await _dns_slots.acquire()
    # Keep the slot until the resolver thread finishes, even after a timeout.
    try:
        task = asyncio.get_running_loop().run_in_executor(
            _dns_pool,
            partial(socket.getaddrinfo, host + ".", 443, type=socket.SOCK_STREAM),
        )
    except RuntimeError as exc:
        _dns_slots.release()
        raise MetadataUnavailable from exc

    def finished(done):
        _dns_slots.release()
        if not done.cancelled():
            done.exception()

    task.add_done_callback(finished)
    records = await asyncio.shield(task)
    addresses = [ipaddress.ip_address(record[4][0]) for record in records]
    if not addresses or any(
        not ip.is_global
        or ip.is_multicast
        or ip.is_reserved
        or ip in ipaddress.ip_network("64:ff9b::/96")
        or (ip.version == 6 and (ip.ipv4_mapped or ip.sixtofour or ip.teredo))
        for ip in addresses
    ):
        raise ValueError
    return str(min(addresses, key=lambda ip: ip.version))


async def fetch(url: str, host: str) -> bytes:
    address = await resolve(host)
    # Connect to the checked address, retaining the original TLS and HTTP identity.
    target = httpx.URL(url).copy_with(host=address)
    async with httpx.AsyncClient(trust_env=False, timeout=3) as client:
        async with client.stream(
            "GET",
            target,
            extensions={"sni_hostname": host},
            headers={
                "Host": host,
                "Accept": "application/json",
                "Accept-Encoding": "identity",
            },
        ) as response:
            if response.is_server_error or response.status_code in (408, 429):
                raise MetadataUnavailable
            media = (
                response.headers.get("content-type", "").split(";")[0].strip().lower()
            )
            if (
                response.status_code != 200
                or not re.fullmatch(r"application/(?:[a-z0-9.-]+[+])?json", media)
                or response.headers.get("content-encoding", "identity") != "identity"
            ):
                raise ValueError
            data = bytearray()
            async for chunk in response.aiter_raw():
                if len(data) + len(chunk) > MAX_BYTES:
                    raise ValueError
                data.extend(chunk)
            return bytes(data)


def unique_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError
    return result


async def callbacks(client_id: str, requested: str) -> list[str]:
    try:
        if _fetch_slots.locked():
            raise MetadataUnavailable
        async with asyncio.timeout(3), _fetch_slots:
            host = public_host(client_id)
            path = loopback_path(requested)
            if not path and public_host(requested) != host:
                return []
            raw = await fetch(client_id, host)
            doc = json.loads(raw.decode(), object_pairs_hook=unique_fields)
            if not isinstance(doc, dict):
                return []
            urls = doc.get("redirect_uris")
            if (
                doc.get("client_id") != client_id
                or not isinstance(doc.get("client_name"), str)
                or not doc["client_name"].strip()
                or doc.get("token_endpoint_auth_method") != "none"
                or not isinstance(urls, list)
                or not all(isinstance(uri, str) and uri.isprintable() for uri in urls)
                or (
                    requested not in urls
                    and not (path and any(loopback_path(uri) == path for uri in urls))
                )
                or "client_secret" in doc
            ):
                return []
            return [requested]
    except (OSError, httpx.TransportError) as exc:
        raise MetadataUnavailable from exc
    except (ValueError, httpx.HTTPError, httpx.InvalidURL, RecursionError):
        return []
