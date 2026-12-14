import {
  Body,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import * as React from 'npm:react@18.3.1'
import { EventCards } from './event-cards.tsx'
import type { EmailBrand, RichEmailEvent } from '../emailEvents.ts'
import { dailyEventsHeading, type DailyEmailEvent } from '../dailyEvents.ts'
import { eventHeadline } from '../../_shared/eventTitle.ts'

interface EmailStory {
  id: string;
  title: string;
  thumbnail_url: string | null;
  source_name: string;
  story_url: string;
}

interface DailyRoundupEmailProps {
  topicName: string;
  topicSlug: string;
  topicLogoUrl?: string;
  date: string;
  dateParam: string; // YYYY-MM-DD format for URL
  stories: EmailStory[];
  baseUrl: string;
  unsubscribeUrl?: string;
  isSlowNewsDay?: boolean;
  audioUrl?: string; // Audio briefing URL if available
  introHeading?: string; // Segment personalisation (partner site)
  introText?: string;
  events?: DailyEmailEvent[]; // Events today/tomorrow (block omitted when empty)
  eventsFirst?: boolean; // Events-led feed (or no news): events before stories
  richEvents?: RichEmailEvent[]; // Events-focused emails: picture-led cards (same events as `events`)
  brand?: EmailBrand;
}

export const DailyRoundupEmail = ({
  topicName = 'Your Topic',
  topicSlug = 'topic',
  topicLogoUrl,
  date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
  dateParam = new Date().toISOString().split('T')[0],
  stories = [],
  baseUrl = 'https://curatr.pro',
  unsubscribeUrl,
  isSlowNewsDay = false,
  audioUrl,
  introHeading,
  introText,
  events = [],
  eventsFirst = false,
  richEvents,
  brand,
}: DailyRoundupEmailProps) => (
  <Html style={html}>
    <Head>
      <meta name="color-scheme" content="light" />
      <meta name="supported-color-schemes" content="light" />
      <style>
        {`
          html, body { background: #ffffff !important; }
          * { -webkit-text-size-adjust: 100%; }
        `}
      </style>
    </Head>
    <Preview>{topicName} Daily Briefing • {stories.length > 0 ? `${stories.length} stories` : dailyEventsHeading(events)}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={header}>
          {topicLogoUrl ? (
            <Img src={topicLogoUrl} alt={topicName} style={topicLogo} />
          ) : (
            <Heading style={h1}>{topicName}</Heading>
          )}
          <Text style={subtitle}>Daily Briefing • {date}</Text>
        </Section>

        <Hr style={hr} />

        {(introHeading || introText) && (
          <Section style={introSection}>
            {introHeading && <Text style={introHeadingStyle}>{introHeading}</Text>}
            {introText && <Text style={introTextStyle}>{introText}</Text>}
          </Section>
        )}



        {isSlowNewsDay && stories.length > 0 && (
          <Section style={slowNewsDaySection}>
            <Text style={slowNewsDayText}>
              Yesterday was a slow news day, but here are some things you might have missed from the week:
            </Text>
          </Section>
        )}

        {eventsFirst && events.length > 0 && (richEvents && brand
          ? <>
              <EventCards events={richEvents} heading={dailyEventsHeading(events)} brand={brand} />
              {stories.length > 0 && <Hr style={hr} />}
            </>
          : renderEvents(events, dailyEventsHeading(events), true, stories.length > 0))}

        {stories.length > 0 ? (
          <Section style={storiesSection}>
            {stories.map((story) => (
              <Link key={story.id} href={story.story_url} target="_blank" style={storyLink}>
                <Section style={storyCard}>
                  <Row>
                    {story.thumbnail_url && (
                    <Column style={thumbnailColumn}>
                        <Img
                          src={story.thumbnail_url}
                          alt={`${story.title} thumbnail`}
                          width={80}
                          height={80}
                          style={thumbnail}
                        />
                    </Column>
                    )}
                    <Column style={story.thumbnail_url ? contentColumn : textOnlyColumn}>
                      <Text style={storyTitle}>{story.title}</Text>
                      <Text style={sourceName}>{story.source_name}</Text>
                    </Column>
                  </Row>
                </Section>
              </Link>
            ))}
          </Section>
        ) : events.length === 0 ? (
          <Section style={emptySection}>
            <Text style={emptyText}>No stories for this day.</Text>
          </Section>
        ) : null}

        {!eventsFirst && events.length > 0 && renderEvents(events, dailyEventsHeading(events), false)}

        <Hr style={hr} />

        <Section style={ctaSection}>
          {audioUrl && (
            <Link href={audioUrl} target="_blank" style={ctaButtonListen}>
              🎧 Listen
            </Link>
          )}
          <Link href={`${baseUrl}/feed/${topicSlug}/daily/${dateParam}`} target="_blank" style={brand ? { ...ctaButtonPrimary, backgroundColor: brand.fill, color: brand.onFill } : ctaButtonPrimary}>
            View Daily Briefing →
          </Link>
          <Link href={`${baseUrl}/feed/${topicSlug}`} target="_blank" style={ctaButtonSecondary}>
            Visit Feed
          </Link>
        </Section>

        <Section style={footer}>
          <Text style={footerText}>You're receiving this because you subscribed to daily briefing updates.</Text>
          <Link href={unsubscribeUrl || `${baseUrl}/feed/${topicSlug}?unsubscribe=daily`} target="_blank" style={footerLink}>
            Unsubscribe
          </Link>
          <Text style={poweredBy}>
            <Link href={baseUrl} target="_blank" style={poweredByLink}>curatr.pro</Link>
          </Text>
        </Section>
      </Container>
    </Body>
  </Html>
)

export default DailyRoundupEmail

const html = {
  backgroundColor: '#ffffff',
}

/** The events part: before the stories (events-led feeds, or no news) or after them. */
const renderEvents = (events: DailyEmailEvent[], heading: string, first: boolean, ruleAfter = first) => (
  <>
    {!first && <Hr style={hr} />}
      <Section style={eventsSection}>
        <Text style={eventsHeading}>{heading}</Text>
        {events.map((event) => (
          <Section key={event.id} style={eventCard}>
            <Text style={eventMeta}>
              {event.date_label} • {event.time_label}
            </Text>
            {event.url ? (
              <Link href={event.url} target="_blank" style={eventTitleLink}>
                {eventHeadline(event.title)}
              </Link>
            ) : (
              <Text style={eventTitle}>{eventHeadline(event.title)}</Text>
            )}
            {event.location && <Text style={eventLocation}>{event.location}</Text>}
            {event.also && event.also.length > 0 && (
              <Text style={eventLocation}>
                Also at {event.also.map((m, i) => (
                  <React.Fragment key={m.url}>{i > 0 ? ', ' : ''}<Link href={m.url} target="_blank" style={{ color: 'inherit', textDecoration: 'underline' }}>{m.name}</Link></React.Fragment>
                ))}
              </Text>
            )}
          </Section>
        ))}
      </Section>
    {ruleAfter && <Hr style={hr} />}
  </>
);

const main = {
  backgroundColor: '#ffffff',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif',
}

const container = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  padding: '20px 0 32px',
  marginBottom: '64px',
  maxWidth: '600px',
}

const header = {
  backgroundColor: '#ffffff',
  padding: '32px 32px 16px',
  textAlign: 'center' as const,
}

const topicLogo = {
  display: 'block',
  margin: '0 auto 12px',
  maxWidth: '320px',
  maxHeight: '96px',
  width: 'auto',
  height: 'auto',
}

const h1 = {
  color: '#111827',
  fontSize: '28px',
  fontWeight: '700',
  margin: '0 0 8px',
  padding: '0',
}

const subtitle = {
  color: '#6b7280',
  fontSize: '14px',
  fontWeight: '600',
  margin: '0',
}

const hr = {
  borderColor: '#e5e7eb',
  margin: '16px 32px',
}

const storiesSection = {
  padding: '8px 32px',
}

const storyLink = {
  textDecoration: 'none',
}

const storyCard = {
  backgroundColor: '#f9fafb',
  borderRadius: '12px',
  padding: '12px',
  marginBottom: '12px',
}

const thumbnailColumn = {
  width: '80px',
  verticalAlign: 'top' as const,
}

const thumbnail = {
  borderRadius: '8px',
  objectFit: 'cover' as const,
  width: '80px',
  height: '80px',
}

const contentColumn = {
  paddingLeft: '12px',
  verticalAlign: 'top' as const,
}

const textOnlyColumn = {
  verticalAlign: 'top' as const,
}

const storyTitle = {
  color: '#111827',
  fontSize: '15px',
  fontWeight: '600',
  lineHeight: '20px',
  margin: '0 0 6px',
}

const sourceName = {
  color: '#6b7280',
  fontSize: '12px',
  margin: '0',
}

const emptySection = {
  padding: '32px',
  textAlign: 'center' as const,
}

const emptyText = {
  color: '#6b7280',
  fontSize: '14px',
}

const ctaSection = {
  padding: '16px 32px 24px',
  textAlign: 'center' as const,
}

const ctaButtonListen = {
  backgroundColor: '#10b981',
  borderRadius: '8px',
  color: '#ffffff',
  display: 'inline-block',
  fontSize: '14px',
  fontWeight: '700',
  padding: '12px 24px',
  textDecoration: 'none',
  marginRight: '12px',
}

const ctaButtonPrimary = {
  backgroundColor: '#6366f1',
  borderRadius: '8px',
  color: '#ffffff',
  display: 'inline-block',
  fontSize: '14px',
  fontWeight: '700',
  padding: '12px 24px',
  textDecoration: 'none',
  marginRight: '12px',
}

const ctaButtonSecondary = {
  backgroundColor: '#f3f4f6',
  borderRadius: '8px',
  color: '#111827',
  display: 'inline-block',
  fontSize: '14px',
  fontWeight: '700',
  padding: '12px 24px',
  textDecoration: 'none',
}

const footer = {
  backgroundColor: '#ffffff',
  padding: '0 32px 16px',
  textAlign: 'center' as const,
}

const footerText = {
  color: '#9ca3af',
  fontSize: '11px',
  lineHeight: '18px',
  margin: '0 0 8px',
}

const footerLink = {
  color: '#6366f1',
  fontSize: '11px',
  textDecoration: 'underline',
}

const poweredBy = {
  color: '#9ca3af',
  fontSize: '11px',
  marginTop: '16px',
}

const poweredByLink = {
  color: '#6b7280',
  textDecoration: 'none',
  fontWeight: '700',
}

const slowNewsDaySection = {
  padding: '16px 32px 8px',
  textAlign: 'center' as const,
}

const slowNewsDayText = {
  backgroundColor: '#fef3c7',
  borderRadius: '8px',
  color: '#92400e',
  fontSize: '14px',
  fontStyle: 'italic' as const,
  padding: '12px 16px',
  margin: '0',
}

const introSection = {
  padding: '0 16px 8px',
}

const introHeadingStyle = {
  color: '#111827',
  fontSize: '17px',
  fontWeight: '700',
  margin: '0 0 6px',
}

const introTextStyle = {
  color: '#374151',
  fontSize: '15px',
  lineHeight: '22px',
  margin: '0',
}

const eventsSection = {
  padding: '8px 32px 16px',
}

const eventsHeading = {
  color: '#111827',
  fontSize: '13px',
  fontWeight: '700',
  letterSpacing: '0.08em',
  textTransform: 'uppercase' as const,
  margin: '0 0 12px',
}

const eventCard = {
  borderLeft: '2px solid #e5e7eb',
  padding: '0 0 0 12px',
  margin: '0 0 14px',
}

const eventMeta = {
  color: '#6b7280',
  fontSize: '12px',
  fontWeight: '600',
  margin: '0 0 2px',
}

const eventTitle = {
  color: '#111827',
  fontSize: '15px',
  fontWeight: '600',
  lineHeight: '20px',
  margin: '0',
}

const eventTitleLink = {
  color: '#111827',
  fontSize: '15px',
  fontWeight: '600',
  lineHeight: '20px',
  textDecoration: 'none',
  display: 'block',
}

const eventLocation = {
  color: '#6b7280',
  fontSize: '13px',
  margin: '2px 0 0',
}
