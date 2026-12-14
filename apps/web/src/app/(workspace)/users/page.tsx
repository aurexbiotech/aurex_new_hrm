import { serverApi } from '@/lib/session';
import { UserAdmin, type UserRow } from '@/components/users';
export default async function UsersPage() {
  return (
    <UserAdmin
      users={await serverApi<UserRow[]>('users')}
      mode={process.env.AUTH_MODE ?? 'local'}
    />
  );
}
