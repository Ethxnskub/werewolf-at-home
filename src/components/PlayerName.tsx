/** "Nick (username)". Guests, and everyone where there are no accounts, have only the nickname. */
export function PlayerName({ name, username }: { name: string; username?: string | null }) {
  return (
    <>
      {name}
      {username && (
        <>
          {' '}
          <span className="username">({username})</span>
        </>
      )}
    </>
  );
}
