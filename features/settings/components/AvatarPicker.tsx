import { useState } from "react";
import { Avatar } from "../../../components/atoms/Avatar";
import { Button } from "../../../components/atoms/Button";
import { Modal } from "../../../components/molecules/Modal";
import { AVATAR_FACES, AVATAR_HAIRS } from "../../../constants";
import { HAIR_COLORS } from "../../../helpers/avatar";
import { useT } from "../../../hooks/useT";
import { COMMON_MESSAGES } from "../../../messages/common";
import type { AvatarChoice } from "../../../types";
import { SETTINGS_MESSAGES } from "../messages";

interface Props {
  name: string;
  /** The avatar shown today; the picker starts from it. */
  current: AvatarChoice;
  onSave: (choice: AvatarChoice) => Promise<void>;
  onClose: () => void;
}

/** Pick a face and a hair color; nothing is saved until Save. */
export function AvatarPicker({ name, current, onSave, onClose }: Props) {
  const tr = useT(SETTINGS_MESSAGES);
  const tc = useT(COMMON_MESSAGES);
  const [draft, setDraft] = useState<AvatarChoice>(current);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      console.error("Failed to save avatar:", err);
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Modal open title={tr("avatar.title")} onClose={onClose}>
      <div className="picker">
        <div className="preview">
          <Avatar name={name} choice={draft} size={112} />
        </div>

        <div className="group">
          <span className="heading" id="avatar-face">
            {tr("avatar.face")}
          </span>
          <div className="faces" role="radiogroup" aria-labelledby="avatar-face">
            {AVATAR_FACES.map((face) => (
              <button
                key={face}
                type="button"
                role="radio"
                aria-checked={draft.face === face}
                aria-label={tr(`avatar.face.${face}`)}
                className={`option${draft.face === face ? " is-active" : ""}`}
                onClick={() => setDraft({ ...draft, face })}
              >
                <Avatar name={name} choice={{ face, hair: draft.hair }} size={56} />
              </button>
            ))}
          </div>
        </div>

        <div className="group">
          <span className="heading" id="avatar-hair">
            {tr("avatar.hair")}
          </span>
          <div className="hairs" role="radiogroup" aria-labelledby="avatar-hair">
            {AVATAR_HAIRS.map((hair) => (
              <button
                key={hair}
                type="button"
                role="radio"
                aria-checked={draft.hair === hair}
                aria-label={tr(`avatar.hair.${hair}`)}
                title={tr(`avatar.hair.${hair}`)}
                className={`option${draft.hair === hair ? " is-active" : ""}`}
                onClick={() => setDraft({ ...draft, hair })}
              >
                <span className="swatch" style={{ background: HAIR_COLORS[hair] }} />
              </button>
            ))}
          </div>
        </div>

        {failed && (
          <p className="error" role="alert">
            {tr("avatar.saveError")}
          </p>
        )}

        <div className="actions">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {tc("action.cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy}>
            {busy ? tc("action.saving") : tc("action.save")}
          </Button>
        </div>
      </div>

      <style jsx>{`
        .picker {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .preview {
          display: flex;
          justify-content: center;
        }

        .group {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .heading {
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--fg-2);
        }

        /* Faces in rows of four, colors in rows of eight: both fit a phone's
           sheet and the desktop dialog without wrapping unevenly. */
        .faces,
        .hairs {
          display: grid;
          justify-content: start;
          gap: 8px;
        }

        .faces {
          grid-template-columns: repeat(4, auto);
        }

        .hairs {
          grid-template-columns: repeat(8, auto);
        }

        .option {
          display: inline-flex;
          padding: 3px;
          border: 2px solid transparent;
          border-radius: 50%;
          background: transparent;
          cursor: pointer;
        }

        .option:hover {
          border-color: var(--line);
        }

        .option.is-active {
          border-color: var(--accent);
        }

        .swatch {
          width: var(--swatch, 32px);
          height: var(--swatch, 32px);
          border-radius: 50%;
          border: 1px solid var(--line);
        }

        .error {
          margin: 0;
          font-size: 0.85rem;
          color: var(--accent-hot);
        }

        .actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
        }

        @media (max-width: 767px) {
          .hairs {
            gap: 4px;
            --swatch: 28px;
          }
        }
      `}</style>
    </Modal>
  );
}
