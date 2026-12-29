# Crowdians MVP API

Python 3.13과 uv를 사용한다. `apps/api`에서 실행한다. API 자체에는 Node.js가 필요하지 않다. CLI 연동은 Node.js 22.24.0 이상, MCP 연동은 24.24.0 이상이 필요하다. 전체 연동 테스트는 루트 `.nvmrc`의 24.24.0과 `apps/mcp`의 설치된 의존성을 사용한다.

```sh
uv venv --python 3.13 .venv
source .venv/bin/activate
uv sync --locked
cp -n .env.example .env.local
```

프로세스 ENVIRONMENT가 prod 또는 production이면 .env.prod를 읽고 나머지는 .env.local을 읽는다. 프로세스 환경변수가 파일보다 우선한다. 두 파일을 병합하지 않는다.

**기존 환경에서 복사한 파일은 원래 DB를 가리킬 수 있다.** 실행 전 POSTGRES_DSN을 독립 MVP DB의 postgresql+asyncpg 주소로 지정한다. 온라인 Alembic은 POSTGRES_MIGRATION_DSN이 설정되면 해당 주소를 우선하므로 이 값도 별도로 확인한다. 로컬 개발 전용 DB를 별도로 생성한다.

POSTGRES_POOL_SIZE, POSTGRES_MAX_OVERFLOW, POSTGRES_POOL_TIMEOUT_SECONDS 기본값은 각각 5, 10, 30초다. POSTGRES_CONNECT_TIMEOUT_SECONDS와 POSTGRES_COMMAND_TIMEOUT_SECONDS 기본값은 5초와 30초다. readiness 전체 제한은 5초다.

연결 구조는 Alembic `0015`부터 지원한다. 기존 DB라면 백업과 대상 주소를 먼저 확인한다. `alembic upgrade head --sql`은 SQL만 출력한다. 실제 적용과 서버 기동은 아래 순서로 진행한다.

```sh
alembic current
alembic upgrade head
uvicorn crowdians_api.main:create_app --factory --host 127.0.0.1 --port 8000
```

프로필 사진도 등록하려면 위 마지막 줄 대신 `uv run --locked --group image-worker python tools/dev_with_images.py`을 사용한다. API만 실행하면 사진 조회와 삭제는 되지만 업로드는 503으로 실패한다.

GET /health/live는 프로세스가 응답하면 200 alive, GET /health/ready는 SELECT 1 성공 시 200 ready, 연결 실패 시 503 Database unavailable을 반환한다. /docs에서 실행 가능한 계약을 확인한다. 서버 기동 시 DDL은 실행하지 않는다.

## 로컬 검사

PATH에 initdb와 pg_ctl이 필요하다. 사진 관련 검사에는 시스템 libvips도 필요하다. 일반 사용자로 실행한다. pytest는 임시 Unix 소켓 전용 클러스터를 생성하고 종료 후 제거한다.

```sh
ruff check src migrations tests
alembic upgrade head --sql
uv run --isolated --locked --group image-worker pytest -q
```

`0015`는 기존 연결을 저장소 고정형으로 유지한다. 이전 버전은 계정형·선택형 연결을 표현할 수 없다. `downgrade base`는 업무 테이블을 모두 삭제하므로 일회용 DB에서만 실행한다.
