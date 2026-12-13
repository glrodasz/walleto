import Document, { Html, Head, Main, NextScript } from "next/document";
import type { DocumentContext, DocumentInitialProps } from "next/document";
import { requestLocale } from "../i18n/locale";
import type { Language } from "../types";
import { buildInfo } from "../helpers/buildInfo";
import { landingLanguageFor } from "../features/landing/routes";
import { THEME_BOOT } from "../helpers/themeBoot";

type Props = DocumentInitialProps & { language: Language };

export default function AppDocument({ language }: Props) {
  // data-env recolours the accent per build (styles/globals.css); the favicon
  // follows. The .ico and touch icon are blue rasters, so only production
  // links them — elsewhere a browser could prefer them over the tinted SVG.
  const { env, favicon } = buildInfo();
  return (
    <Html lang={language} data-theme="light" data-env={env}>
      <Head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <link rel="icon" href={favicon} type="image/svg+xml" />
        {env === "production" && (
          <>
            <link rel="icon" href="/favicon.ico" sizes="any" />
            <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          </>
        )}
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}

// Same resolution as pages/_app.tsx, so <html lang> matches the text. The
// landing's /en, /es and /pt speak their own language whatever the cookie says.
AppDocument.getInitialProps = async (ctx: DocumentContext): Promise<Props> => {
  const initialProps = await Document.getInitialProps(ctx);
  return {
    ...initialProps,
    language: landingLanguageFor(ctx.pathname) ?? requestLocale(ctx.req),
  };
};
