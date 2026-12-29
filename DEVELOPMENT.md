# 로컬 개발

Node.js 24.24.0, pnpm, Python 3.13, uv, PostgreSQL을 준비합니다. 각 명령은 저장소 루트에서 새 터미널을 열고 시작합니다.

## API

```sh
cd apps/api
uv sync --locked
cp -n .env.example .env.local
```

로컬 개발 전용 데이터베이스를 만들고 POSTGRES_DSN에 postgresql+asyncpg 형식의 주소를 입력합니다. POSTGRES_MIGRATION_DSN은 비워 두면 같은 DB를 사용합니다. API_JWT_SECRET과 INTERNAL_AUTH_EXCHANGE_SECRET에는 각각 다른 임의 값을 사용합니다. 필요한 값마다 `openssl rand -hex 32`를 별도로 실행할 수 있습니다. 환경 파일을 공유하지 마세요.

```sh
uv run alembic upgrade head
uv run uvicorn crowdians_api.main:create_app --factory --host 127.0.0.1 --port 8000
```

확인 주소는 http://127.0.0.1:8000/health/ready 입니다. 프로필 이미지 업로드에는 [별도 변환기](apps/api/README.md)가 필요합니다.

## 웹

```sh
cd apps/web
pnpm install --frozen-lockfile
cp -n .env.example .env.local
```

INTERNAL_AUTH_EXCHANGE_SECRET에 위 API와 같은 값을 설정합니다. 로그인 공급자별 키는 별도로 설정해야 합니다. `pnpm dev`를 실행하고 http://localhost:3000 을 엽니다. 이메일 발송과 사용 분석은 로컬에서 기본적으로 꺼져 있습니다.

## MCP

[원격 개발 설정](apps/mcp/README.md)에 따라 웹·API·MCP의 주소와 별도의 게이트웨이 키를 맞추세요. 터미널에서 `cd apps/mcp` 후 `npm ci`와 `npm start`를 실행합니다. 설정을 바꿨다면 관련 프로세스를 다시 시작합니다.
