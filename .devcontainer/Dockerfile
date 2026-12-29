FROM node:22-alpine

ENV NEXT_TELEMETRY_DISABLED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN apk add --no-cache \
        bash \
        ca-certificates \
        curl \
        git \
        github-cli \
        openssh-client \
        py3-yaml \
        python3

WORKDIR /workspace

USER node

RUN git config --global --add safe.directory '*' \
    && git config --global core.autocrlf true \
    && git config --global worktree.useRelativePaths true \
    && git config --global credential.https://github.com.helper '!gh auth git-credential'

HEALTHCHECK --interval=60s --timeout=5s --retries=2 \
    CMD node -v >/dev/null 2>&1 && python3 --version >/dev/null 2>&1 || exit 1

CMD ["sleep", "infinity"]
