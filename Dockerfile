FROM node:22-slim

# Install git and common build tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user for sandboxed execution
RUN groupadd -r agent && useradd -r -g agent -m -s /bin/bash agent

# Set up workspace
RUN mkdir -p /workspace /app && chown -R agent:agent /workspace /app

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm install --production=false

# Copy source and build
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# Drop to non-root
USER agent

# Workspace is the mount point for user code
WORKDIR /workspace

# No network by default (override with --network if needed)
# Run the agent
ENTRYPOINT ["node", "/app/dist/cli.js"]
