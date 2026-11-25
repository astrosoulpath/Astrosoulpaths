import { realpath, lstat, unlink } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import type { Auth } from 'firebase-admin/auth';
import type { Server } from 'socket.io';

export class PrivateLocalStorageErasure {
  constructor(private readonly root: string) {}
  async eraseOwned(ownerId: string, objectKeys: readonly string[]) {
    if (!/^[a-zA-Z0-9-]+$/.test(ownerId))
      throw new Error('INVALID_STORAGE_OWNER');
    const root = await realpath(this.root);
    for (const key of objectKeys) {
      if (
        isAbsolute(key) ||
        !key.startsWith(ownerId + '/') ||
        key.split(/[\\/]/).includes('..') ||
        key.includes('\\')
      )
        throw new Error('STORAGE_SCOPE_REJECTED');
      const file = resolve(root, key),
        parent = await realpath(resolve(file, '..'));
      if (
        relative(root, parent).startsWith('..') ||
        isAbsolute(relative(root, parent))
      )
        throw new Error('STORAGE_SCOPE_REJECTED');
      try {
        const stat = await lstat(file);
        if (stat.isSymbolicLink() || !stat.isFile())
          throw new Error('STORAGE_SCOPE_REJECTED');
        await unlink(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
          throw new Error('STORAGE_ERASURE_RETRY');
      }
    }
  }
}
export class FirebaseErasure {
  // Explicit Auth instance only: never discover ADC/credentials or initialize a production app here.
  constructor(
    private readonly auth: Pick<
      Auth,
      'revokeRefreshTokens' | 'updateUser' | 'deleteUser'
    >,
  ) {}
  async revoke(uid: string) {
    try {
      await this.auth.revokeRefreshTokens(uid);
      await this.auth.updateUser(uid, { disabled: true });
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/user-not-found')
        throw new Error('FIREBASE_RETRY');
    }
  }
  async erase(uid: string) {
    try {
      await this.auth.deleteUser(uid);
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/user-not-found')
        throw new Error('FIREBASE_RETRY');
    }
  }
}
const namespaces = new Set<Pick<Server, 'fetchSockets'>>();
export function registerErasureNamespace(server: Pick<Server, 'fetchSockets'>) {
  namespaces.add(server);
}
export function registeredErasureSockets() {
  return new AccountSocketDisconnector([...namespaces]);
}
export class AccountSocketDisconnector {
  constructor(
    private readonly servers: readonly Pick<Server, 'fetchSockets'>[],
  ) {}
  async disconnect(canonicalId: string, subjects: readonly string[]) {
    // fetchSockets/disconnectSockets support the configured Socket.IO adapter, including Redis fan-out.
    // Client-supplied room names are never accepted as identity evidence.
    for (const server of this.servers) {
      const sockets = await server.fetchSockets();
      for (const socket of sockets)
        if (
          socket.data?.callUserId === canonicalId ||
          socket.data?.userId === canonicalId ||
          subjects.includes(String(socket.data?.supabaseId ?? ''))
        )
          socket.disconnect(true);
    }
  }
}
