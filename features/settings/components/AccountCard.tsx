import { useState } from "react";
import { useUser } from "@auth0/nextjs-auth0/client";
import { Avatar } from "../../../components/atoms/Avatar";
import { Button } from "../../../components/atoms/Button";
import { User } from "../../../components/atoms/Icons";
import { t } from "../../../helpers/i18n";
import { SettingsCard } from "./SettingsCard";
import { SettingsRow } from "./SettingsRow";
import { LOGOUT_HREF, useLogout } from "../../../hooks/useLogout";
import { COMMON_MESSAGES } from "../../../messages/common";
import { usePreferences } from "../../../hooks/usePreferences";
import { useAvatar } from "../../../hooks/useAvatar";
import { useT } from "../../../hooks/useT";
import { useUserDoc } from "../../../hooks/useUserDoc";
import { SETTINGS_MESSAGES } from "../messages";
import { AvatarPicker } from "./AvatarPicker";

/**
 * Who is signed in. Auth0 owns the identity, so "Edit profile" only
 * points at its account page when one is configured
 * (NEXT_PUBLIC_AUTH0_ACCOUNT_URL); without it the card stays read-only.
 */
export function AccountCard() {
  const { user } = useUser();
  const logout = useLogout();
  const accountUrl = process.env.NEXT_PUBLIC_AUTH0_ACCOUNT_URL;
  const { language } = usePreferences();
  const tr = useT(SETTINGS_MESSAGES);
  const tc = useT(COMMON_MESSAGES);
  const avatar = useAvatar();
  const { update } = useUserDoc();
  const [picking, setPicking] = useState(false);
  const name = user?.name ?? "";

  return (
    <SettingsCard
      title={t("settings.account.title", language)}
      subtitle={t("settings.account.subtitle", language)}
      icon={User}
      action={
        accountUrl ? (
          <a href={accountUrl} target="_blank" rel="noreferrer" className="edit">
            <Button variant="secondary" size="sm">
              {tr("account.editProfile")}
            </Button>
          </a>
        ) : undefined
      }
    >
      {avatar && (
        <SettingsRow
          label={tr("account.avatar")}
          info={tr("avatar.info")}
          control={
            <span className="avatar-control">
              <Avatar name={name} choice={avatar} size={40} />
              <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
                {tr("account.avatarChange")}
              </Button>
            </span>
          }
        />
      )}
      {avatar && picking && (
        <AvatarPicker
          name={name}
          current={avatar}
          onSave={(choice) => update({ avatar: choice })}
          onClose={() => setPicking(false)}
        />
      )}
      <SettingsRow label={tc("noun.name")} value={user?.name ?? "—"} />
      <SettingsRow label={tr("account.email")} value={user?.email ?? "—"} />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href={LOGOUT_HREF} className="logout" onClick={logout}>
        {tr("account.logOut")}
      </a>
      <style jsx>{`
        .avatar-control {
          display: inline-flex;
          align-items: center;
          gap: 12px;
        }

        .logout {
          margin-top: 12px;
          align-self: flex-start;
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--accent-hot);
          text-decoration: none;
        }

        .logout:hover {
          text-decoration: underline;
        }
      `}</style>
    </SettingsCard>
  );
}
