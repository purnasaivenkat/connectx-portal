import net from 'node:net';
import tls from 'node:tls';

export interface RateLimitCounter {
  count: number;
  resetAt: number;
}

export interface RateLimitStore {
  readonly mode: 'memory' | 'redis';
  increment(key: string, windowMs: number): Promise<RateLimitCounter>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  readonly mode = 'memory' as const;
  private readonly store = new Map<string, RateLimitCounter>();

  async increment(key: string, windowMs: number): Promise<RateLimitCounter> {
    const now = Date.now();
    if (this.store.size > 2000) {
      for (const [k, v] of this.store.entries()) {
        if (v.resetAt <= now) this.store.delete(k);
      }
    }
    const existing = this.store.get(key);
    if (!existing || existing.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.store.set(key, fresh);
      return fresh;
    }
    existing.count += 1;
    return existing;
  }
}

/**
 * Lightweight Redis RESP-2 rate-limit store (used automatically when REDIS_URL is set).
 * Falls back gracefully to in-memory counting on transient socket failure.
 */
export class RedisRateLimitStore implements RateLimitStore {
  readonly mode = 'redis' as const;
  private readonly url: URL;
  private readonly fallback = new MemoryRateLimitStore();

  constructor(redisUrl: string) {
    this.url = new URL(redisUrl);
  }

  private execCommands(cmds: string[][]): Promise<number[]> {
    return new Promise((resolve, reject) => {
      const port = Number(this.url.port || (this.url.protocol === 'rediss:' ? 6380 : 6379));
      const host = this.url.hostname || '127.0.0.1';
      const useTls = this.url.protocol === 'rediss:';
      const socket = useTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      const timeout = setTimeout(() => {
        socket.destroy(new Error('Redis timeout'));
      }, 1500);

      const allCmds = [...cmds];
      const password = decodeURIComponent(this.url.password || '');
      const username = decodeURIComponent(this.url.username || '');
      let authReplies = 0;
      if (password) {
        allCmds.unshift(username ? ['AUTH', username, password] : ['AUTH', password]);
        authReplies = 1;
      }

      const encode = (parts: string[]) =>
        `*${parts.length}\r\n${parts.map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join('')}`;

      let raw = '';
      const targetReplies = allCmds.length;

      socket.on('connect', () => {
        socket.write(allCmds.map(encode).join(''));
      });

      socket.on('data', (chunk) => {
        raw += chunk.toString('utf8');
        const lines = raw.split('\r\n');
        const complete = lines.slice(0, -1);
        if (complete.length >= targetReplies) {
          clearTimeout(timeout);
          socket.end();
          const nums = complete
            .slice(authReplies)
            .map((line) => (line.startsWith(':') ? Number(line.slice(1)) : 0));
          resolve(nums);
        }
      });

      socket.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }

  async increment(key: string, windowMs: number): Promise<RateLimitCounter> {
    const namespaced = `cx:rl:${key}`;
    try {
      const [count, ttlMs] = await this.execCommands([
        ['INCR', namespaced],
        ['PTTL', namespaced],
      ]);
      if (count === 1 || ttlMs < 0) {
        await this.execCommands([['PEXPIRE', namespaced, String(windowMs)]]);
      }
      const effectiveTtl = ttlMs > 0 ? ttlMs : windowMs;
      return { count, resetAt: Date.now() + effectiveTtl };
    } catch {
      return this.fallback.increment(key, windowMs);
    }
  }
}

export function createRateLimitStore(redisUrl?: string): RateLimitStore {
  if (redisUrl && redisUrl.trim()) {
    try {
      return new RedisRateLimitStore(redisUrl.trim());
    } catch {
      // ignore invalid URL and fall back
    }
  }
  return new MemoryRateLimitStore();
}
