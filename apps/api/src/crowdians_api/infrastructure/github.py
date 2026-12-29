import httpx


class ProviderError(Exception):
    pass


async def metadata(token, path, params=None):
    try:
        async with httpx.AsyncClient(
            base_url="https://api.github.com", trust_env=False, timeout=10
        ) as client:
            result = await client.get(
                path,
                params=params,
                headers={
                    "Authorization": "Bearer " + token,
                    "Accept": "application/vnd.github+json",
                },
            )
            if not result.is_success:
                raise ProviderError
            return result.json()
    except (httpx.HTTPError, ValueError):
        raise ProviderError from None
