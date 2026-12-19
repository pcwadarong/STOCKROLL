import { Text } from '@seed-design/react';
import { Link } from 'react-router';

import { labelTitle } from '@/shared/ui/label.css';
import { PageHeader } from '@/shared/ui/PageHeader';
import { PageShell } from '@/widgets/page-shell';

import * as css from './LegalPage.css';

type LegalDocument = {
  title: string;
  updated: string;
  sections: readonly { heading: string; body: readonly string[] }[];
  other: { to: string; label: string };
};

const CONTACT =
  'Questions or requests can be sent to the support email shown on the Google sign-in screen for STOCKROLL.';

const PRIVACY: LegalDocument = {
  title: 'Privacy Policy',
  updated: 'December 20, 2026',
  other: { to: '/terms', label: 'Terms of Service' },
  sections: [
    {
      heading: 'Summary',
      body: [
        'STOCKROLL is a personal photo-framing app. The photos you frame are processed on your device and are never uploaded to or stored on our servers.',
        'The only image we store is an example photo that you choose to attach to one of your recipes.',
      ],
    },
    {
      heading: 'What we collect',
      body: [
        'If you sign in with Google, we receive your name, email address, profile picture link and profile identifier from Google to create your account. The sign-in tokens Google issues with them are stored encrypted, and we do not use them to reach anything else in your Google account. While you are signed in, we also keep which browser the session belongs to.',
        'When signed in, the records you enter — cameras, lenses, films, recipes and shot notes, including any links you add — are stored in our database so you can use them on your other devices.',
        'If you attach an example photo to a recipe, a reduced copy of that one photo is stored: it is resized on your device and re-encoded without its metadata (no location, camera or date information) before it is uploaded. Each recipe holds at most one, only your account can view it, and you can remove it at any time. Deleting the recipe deletes its photo.',
        'To find and fix problems, our server keeps short-lived technical logs of requests: the time, which part of the service was called, how long it took and whether it failed. We do not write your name, email address or the contents of your records to them.',
        'To see how the site is used and how fast it loads, we use Cloudflare Web Analytics. For each page viewed, it records the page address (which can include the identifier of a record, but nothing after a “?”), the page that linked to it, the country, browser, operating system, type of device and loading times. It does not use cookies, and we do not send it your photos, your name, your email address or the contents of your records.',
        'Without an account, the cameras, lenses, films and recipes you enter are kept in this browser’s own storage and are not sent to us. When you sign in, they are added to your account and removed from the browser; if the account already has records, we ask first. Clearing the browser’s data deletes them.',
      ],
    },
    {
      heading: 'What we do not collect',
      body: [
        'The photos you open in the frame editor or read a recipe from, their thumbnails and their location data (GPS) never reach our servers. Exported images are re-encoded on your device and carry no original metadata.',
        'Location data is never collected, including from a recipe example photo: its metadata is removed before upload.',
        'We do not show ads, use advertising trackers or follow you across other sites.',
      ],
    },
    {
      heading: 'How data is stored',
      body: [
        'Account data, records and recipe example photos are stored with Cloudflare, which also serves the app. Every record and photo is limited to the account that created it; example photos are kept in private storage with no public link.',
        'We do not sell or share your data with third parties beyond these service providers.',
      ],
    },
    {
      heading: 'Your choices',
      body: [
        'You can use the app without an account, except for example photos and use on several devices. You can sign out at any time, and you can ask for your account, records and example photos to be deleted.',
        CONTACT,
      ],
    },
  ],
};

const TERMS: LegalDocument = {
  title: 'Terms of Service',
  updated: 'October 11, 2026',
  other: { to: '/privacy', label: 'Privacy Policy' },
  sections: [
    {
      heading: 'The service',
      body: [
        'STOCKROLL is a personal, non-commercial tool for adding shooting-information frames to photos and keeping notes about gear and film recipes. It is provided free of charge.',
      ],
    },
    {
      heading: 'Your content',
      body: [
        'Your photos and the records you enter remain yours. You are responsible for having the right to use the photos you open in the app.',
      ],
    },
    {
      heading: 'No warranty',
      body: [
        'The service is provided “as is”, without warranty of any kind. It may change, be interrupted or be discontinued at any time. Keep your own copies of anything important.',
        'To the extent permitted by law, the operator is not liable for any loss arising from use of the service.',
      ],
    },
    {
      heading: 'Acceptable use',
      body: ['Do not use the service to break the law or to interfere with its operation.'],
    },
    { heading: 'Contact', body: [CONTACT] },
  ],
};

const LegalPage = ({ document }: { document: LegalDocument }) => (
  <PageShell back="/" title={document.title}>
    <article className={css.article}>
      <PageHeader title={document.title} lead={`Last updated ${document.updated}`} />
      {document.sections.map(({ heading, body }) => (
        <section key={heading} className={css.section}>
          <h2 className={labelTitle}>{heading}</h2>
          {body.map(paragraph => (
            <Text key={paragraph} as="p" textStyle="t4Regular" color="fg.neutralMuted">
              {paragraph}
            </Text>
          ))}
        </section>
      ))}
      <Link to={document.other.to} className={css.link}>
        {document.other.label}
      </Link>
    </article>
  </PageShell>
);

/** Public privacy policy, linked from the Google sign-in consent screen. */
export const PrivacyPage = () => <LegalPage document={PRIVACY} />;

/** Public terms of service, linked from the Google sign-in consent screen. */
export const TermsPage = () => <LegalPage document={TERMS} />;
