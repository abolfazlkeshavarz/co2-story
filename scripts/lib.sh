#!/usr/bin/env bash
#
# Shared helpers sourced by the other deploy scripts (and by the Makefile).
# Not meant to be run directly.

# ---------------------------------------------------------------------------
# load_env <file>
#
# Loads a .env-style file WITHOUT using `source`/`.`, which executes every
# line as a shell command. A stray line that isn't a comment or a KEY=VALUE
# assignment would otherwise be run as a command and crash with "command not
# found". This only exports well-formed KEY=VALUE lines and warns (without
# aborting) about anything else.
# ---------------------------------------------------------------------------
load_env() {
  local file="${1:-.env}"
  if [[ ! -f "$file" ]]; then
    echo "Error: $file not found." >&2
    return 1
  fi
  set -a
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
      export "$line"
    else
      echo "Warning: ignoring malformed line in $file: $line" >&2
    fi
  done < "$file"
  set +a
}

# ---------------------------------------------------------------------------
# port_in_use <port>
#
# True if anything — any process, ours or not, containerised or not — is
# already listening on this host port. docker-proxy publishes ports by
# binding them at the OS level like any other process, so a container from
# an unrelated compose project collides just the same, and `ss` sees both.
# ---------------------------------------------------------------------------
port_in_use() {
  local port="$1"

  if command -v ss >/dev/null 2>&1; then
    ss -Htln "( sport = :$port )" 2>/dev/null | grep -q .
    return $?
  fi

  (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null && { exec 3>&-; return 0; }
  return 1
}

# ---------------------------------------------------------------------------
# find_free_port <start>
#
# First free port at or above <start>. Used to pick a loopback-only port for
# the app container when another project is already on this server, so
# deployment proceeds automatically instead of failing on "port is already
# allocated".
# ---------------------------------------------------------------------------
find_free_port() {
  local port="${1:-8090}"
  while port_in_use "$port"; do
    port=$((port + 1))
  done
  echo "$port"
}

# ---------------------------------------------------------------------------
# rand_secret <bytes>
#
# URL/shell-safe random string, suitable for passwords and signing keys.
# ---------------------------------------------------------------------------
rand_secret() {
  local bytes="${1:-32}"
  openssl rand -base64 "$bytes" | tr -d '\n=+/'
}

# ---------------------------------------------------------------------------
# env_get <file> <KEY>
#
# Prints the value of KEY in a .env file (empty if absent). Reads the file as
# data, never executes it.
# ---------------------------------------------------------------------------
env_get() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  grep -E "^${key}=" "$file" | head -1 | cut -d= -f2-
}

# ---------------------------------------------------------------------------
# set_env_value <file> <KEY> <value>
#
# Replaces KEY=... in a .env file, or appends it. Edits the file as data (sed),
# never executes it.
# ---------------------------------------------------------------------------
set_env_value() {
  local file="$1" key="$2" value="$3" escaped
  escaped="$(printf '%s' "$value" | sed -e 's/[\\|&]/\\&/g')"
  if grep -q "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
}
