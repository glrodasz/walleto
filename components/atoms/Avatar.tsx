import { avatarDataUri } from "../../helpers/avatar";
import type { AvatarChoice } from "../../types";

interface Props {
  name: string;
  /** Which drawing to show; without one (nobody signed in yet) the initial stands in. */
  choice?: AvatarChoice | null;
  size?: number;
}

/**
 * The person's avatar: a drawing bundled with the app (helpers/avatar), so
 * nothing about them is sent anywhere to show it. Decorative — whoever
 * places it prints the name beside it.
 */
export function Avatar({ name, choice, size = 32 }: Props) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      className={`avatar${choice ? " has-face" : ""}`}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {choice ? (
        // eslint-disable-next-line @next/next/no-img-element -- an inline data: URI; there is nothing for next/image to optimise.
        <img src={avatarDataUri(choice)} alt="" width={size} height={size} />
      ) : (
        initial
      )}
      <style jsx>{`
        .avatar {
          flex-shrink: 0;
          border-radius: 50%;
          background: var(--accent);
          color: var(--on-accent);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          overflow: hidden;
        }

        .avatar.has-face {
          background: var(--avatar-bg);
        }

        .avatar :global(img) {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
      `}</style>
    </span>
  );
}
