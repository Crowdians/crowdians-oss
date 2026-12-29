# 새 비밀번호 차단 목록

가입·변경·복구에서 새로 입력한 비밀번호만 검사한다. 인증 요청은 서버에 배포된 자료만 읽는다. 사용자의 비밀번호나 해시, 일부 문자열을 외부로 보내지 않는다.

## 어떤 값을 거절하는가

- [Django CommonPasswordValidator](https://docs.djangoproject.com/en/stable/topics/auth/passwords/#django.contrib.auth.password_validation.CommonPasswordValidator)가 배포하는 목록을 사용한다. [목록 도입 기록](https://code.djangoproject.com/ticket/29274)에 따르면 Royce Williams가 Have I Been Pwned 자료에서 정리한 흔한 유출 비밀번호 목록이다. 이 목록에 없는 최신 유출은 탐지하지 못한다.
- 비교할 때만 유니코드 NFKC, 앞뒤 공백 제거, 대소문자 통합을 적용한다. 정규화 전 길이가 유효한 경우를 위해 더 짧은 비교 항목도 유지한다.
- Crowdians, crowdians.com, 크라우디언스와 각각 앞뒤에 숫자·기호·공백을 최대 8자씩 붙인 경우도 거절한다. [NIST의 전체 값 비교 원칙](https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver)에 따라 긴 문장의 일부에 서비스 이름이나 목록 항목이 포함된 것만으로 거절하지 않는다.
- 비교용 파일에는 SHA-256 값만 저장한다. 실제 비밀번호 저장과 확인에는 입력한 값을 그대로 기존 Argon2 처리에 전달한다. API 프로세스는 공개 차단 목록만 메모리에 보관한다.

## 새 배포본 확인과 적용

[현재 출처와 체크섬](../src/crowdians_api/infrastructure/common_passwords.json)에 Django 버전, 배포 파일·목록·라이선스의 체크섬, 전체 비교값 수와 8~256자에 해당하는 수가 들어 있다. 갱신은 관리자가 [도구](../tools/build_password_blocklist.py)를 직접 실행할 때만 진행한다. 정기 작업, 새 저장소, Django 설치가 필요하지 않다.

1. `apps/api`에서 다음 명령으로 [공식 PyPI 최신 배포 정보](https://docs.pypi.org/api/json/#get-a-project)와 Django wheel을 확인한다. 배포 코드를 실행하지 않는다. 이 단계에서는 파일을 바꾸지 않는다.

   ```sh
   PYTHONPATH=src .venv/bin/python tools/build_password_blocklist.py --check
   ```

2. `release_changed`는 배포 버전, `passwords_changed`는 실제 비교 목록, `license_changed`는 라이선스의 변경 여부다. 배포 버전만 새로워질 수도 있다. `entries`와 `eligible`을 확인하고 [PyPI의 Django 파일 정보](https://pypi.org/project/Django/#files)에서 해당 wheel의 SHA-256을 대조한다.

3. 적용할 때는 확인한 64자리 `wheel_sha256`을 아래의 `CHECKED_SHA256` 자리에 넣는다. 확인 후 최신 배포본이 바뀌면 적용하지 않고 다시 확인하도록 안내한다.

   ```sh
   PYTHONPATH=src .venv/bin/python tools/build_password_blocklist.py --update CHECKED_SHA256
   ```

4. `written`에 나온 파일과 [배포 라이선스](../src/crowdians_api/infrastructure/common_passwords.LICENSE)를 검토한다. 변경된 데이터와 출처 파일은 한 커밋에 포함한다. 로컬 파일 갱신만으로 운영에 반영되지 않는다. 배포된 API 프로세스는 새로 시작한 뒤 처음 비밀번호를 설정할 때 목록을 읽는다.

시험판, 철회된 배포본, 버전 하향, 체크섬 불일치 또는 정책 길이에 맞는 항목이 3,000개 미만인 경우는 적용하지 않는다. API에서 목록 파일이나 출처 파일을 확인할 수 없으면 새 비밀번호 설정은 503으로 중단하고 기존 로그인은 유지한다.

## 오프라인 복원

출처 파일과 일치하는 공식 wheel을 미리 준비한 경우 표준 입력으로 원래 비교 목록과 라이선스를 다시 만들 수 있다. 이 경로는 네트워크를 사용하지 않는다.

```sh
PYTHONPATH=src .venv/bin/python tools/build_password_blocklist.py < /path/to/pinned-django.whl
```
