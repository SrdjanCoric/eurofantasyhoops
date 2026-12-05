/** The line after a star press the account refused, at the bottom of the screen where any star can see it. */
export default function FollowSaveError({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <p className="save-toast" role="alert">
      {message}
    </p>
  );
}
