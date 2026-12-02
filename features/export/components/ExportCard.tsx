import { Button } from "../../../components/atoms/Button";
import { Download } from "../../../components/atoms/Icons";
import { SegmentedControl } from "../../../components/molecules/SegmentedControl";
import { useDateFormat } from "../../../hooks/usePreferences";
import { useT } from "../../../hooks/useT";
import { SettingsCard } from "../../settings/components/SettingsCard";
import { SettingsRow } from "../../settings/components/SettingsRow";
import { EXPORT_MESSAGES } from "../messages";
import { EXPORT_FORMATS, EXPORT_MONTHS, type ExportMonths } from "../helpers/range";
import { useExport } from "../hooks/useExport";

/** Settings › General: download the Activity (and, in Excel, the plan) for the last 3, 6 or 12 months. */
export function ExportCard() {
  const t = useT(EXPORT_MESSAGES);
  const { formatDate } = useDateFormat();
  const { months, setMonths, format, setFormat, range, busy, failed, download } = useExport();
  const [y, m, d] = range.from.split("-").map(Number);
  const since = formatDate(new Date(y, m - 1, d), "dayYear");

  return (
    <SettingsCard title={t("card.title")} subtitle={t("card.subtitle")} icon={Download}>
      <SettingsRow
        label={t("period")}
        control={
          <SegmentedControl<`${ExportMonths}`>
            label={t("period")}
            size="sm"
            options={EXPORT_MONTHS.map((n) => ({
              key: `${n}`,
              label: t("period.months", { count: n }),
            }))}
            value={`${months}`}
            onChange={(key) => setMonths(Number(key) as ExportMonths)}
          />
        }
      />
      <SettingsRow
        label={t("format")}
        info={t("card.info")}
        control={
          <SegmentedControl
            label={t("format")}
            size="sm"
            options={EXPORT_FORMATS.map((f) => ({ key: f, label: t(`format.${f}`) }))}
            value={format}
            onChange={setFormat}
          />
        }
      />
      <div className="actions">
        <span className="since">{t("period.since", { date: since })}</span>
        <Button variant="primary" onClick={download} disabled={busy}>
          <Download size={16} />
          {busy ? t("preparing") : t("download")}
        </Button>
      </div>
      {failed && (
        <p className="message" role="alert">
          {t("error")}
        </p>
      )}
      <style jsx>{`
        .actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px 12px;
          padding-top: 12px;
        }

        .since {
          font-size: 0.82rem;
          color: var(--fg-2);
        }

        .message {
          margin: 8px 0 0;
          text-align: right;
          font-size: 0.85rem;
          color: var(--accent-hot);
        }
      `}</style>
    </SettingsCard>
  );
}
