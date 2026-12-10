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
        <div className="choose">
          <div className="groups">
            <div className="group group--face">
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

            <div className="group group--hair">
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
          </div>
          <div className="preview">
            <Avatar name={name} choice={draft} size={128} />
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

        /* The preview sits in the room beside the faces, and the colors run
           the full width below; a phone has no room, so it goes on top. */
        .choose {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          grid-template-areas:
            "face preview"
            "hair hair";
          gap: 20px 24px;
        }

        .groups {
          display: contents;
        }

        .group--face {
          grid-area: face;
        }

        .group--hair {
          grid-area: hair;
        }

        .preview {
          grid-area: preview;
          display: flex;
          align-items: center;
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

        /* Eight per row, spread edge to edge. */
        .hairs {
          grid-template-columns: repeat(8, auto);
          justify-content: space-between;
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
          .choose {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas:
              "preview"
              "face"
              "hair";
          }

          /* Four faces share the sheet's width, each grown to fill its
             column (the Avatar's own size is an inline style). */
          .faces {
            grid-template-columns: repeat(4, minmax(0, 1fr));
            justify-content: stretch;
          }

          .faces .option {
            width: 100%;
          }

          .faces .option :global(.avatar) {
            width: 100% !important;
            height: auto !important;
            aspect-ratio: 1;
          }

          .hairs {
            gap: 4px;
            --swatch: 28px;
          }
        }
      `}</style>
    </Modal>
  );
}
