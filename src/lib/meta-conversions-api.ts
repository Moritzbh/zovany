/**
 * META CONVERSIONS API (CAPI) — Server-side event tracking
 *
 * Sends conversion events directly from server to Meta,
 * improving attribution accuracy and ROAS measurement.
 * Required for iOS 14.5+ privacy changes.
 */

import { createHash } from "crypto";

const META_API_BASE = "https://graph.facebook.com/v25.0";

type EventName =
  | "Purchase"
  | "AddToCart"
  | "ViewContent"
  | "Lead"
  | "CompleteRegistration"
  | "InitiateCheckout"
  | "Search"
  | "AddPaymentInfo"
  | "Subscribe";

interface UserData {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
  externalId?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  fbc?: string; // Facebook click ID cookie
  fbp?: string; // Facebook browser ID cookie
}

interface CustomData {
  value?: number;
  currency?: string;
  contentName?: string;
  contentCategory?: string;
  contentIds?: string[];
  contentType?: string;
  numItems?: number;
  orderId?: string;
}

interface ServerEvent {
  eventName: EventName;
  eventTime: number; // Unix timestamp
  userData: UserData;
  customData?: CustomData;
  eventSourceUrl?: string;
  actionSource: "website" | "app" | "email" | "phone_call" | "chat" | "other";
  eventId?: string; // For deduplication with browser pixel
  /** User has given consent for tracking (GDPR/DSGVO). Event is skipped if false. */
  consentGiven?: boolean;
  /** Enable Limited Data Use for US users (CCPA compliance). */
  limitedDataUse?: boolean;
}

/**
 * Hash user data fields as required by Meta (SHA256, lowercase, trimmed).
 */
function hashForMeta(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  return createHash("sha256").update(normalized).digest("hex");
}

/**
 * Send a single server event to Meta Conversions API.
 */
export async function sendServerEvent(
  pixelId: string,
  accessToken: string,
  event: ServerEvent
): Promise<{ eventsReceived: number; messages: string[] }> {
  return sendServerEvents(pixelId, accessToken, [event]);
}

/**
 * Send multiple server events to Meta Conversions API in a single batch.
 * More efficient than individual calls.
 */
export async function sendServerEvents(
  pixelId: string,
  accessToken: string,
  events: ServerEvent[]
): Promise<{ eventsReceived: number; messages: string[] }> {
  // Filter out events without consent (GDPR/DSGVO compliance)
  const consentedEvents = events.filter((event) => {
    if (event.consentGiven === false) {
      console.warn(`[CAPI] Event ${event.eventName} skipped — no user consent`);
      return false;
    }
    return true;
  });

  if (consentedEvents.length === 0) {
    return { eventsReceived: 0, messages: ["All events skipped — no consent"] };
  }

  const formattedEvents = consentedEvents.map((event) => ({
    event_name: event.eventName,
    event_time: event.eventTime,
    event_source_url: event.eventSourceUrl,
    action_source: event.actionSource,
    event_id: event.eventId,
    user_data: formatUserData(event.userData),
    custom_data: event.customData
      ? {
          value: event.customData.value,
          currency: event.customData.currency || "EUR",
          content_name: event.customData.contentName,
          content_category: event.customData.contentCategory,
          content_ids: event.customData.contentIds,
          content_type: event.customData.contentType,
          num_items: event.customData.numItems,
          order_id: event.customData.orderId,
        }
      : undefined,
    // CCPA Limited Data Use — required for US/California users
    ...(event.limitedDataUse
      ? { data_processing_options: ["LDU"], data_processing_options_country: 1, data_processing_options_state: 1000 }
      : {}),
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${META_API_BASE}/${pixelId}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        data: formattedEvents,
      }),
      signal: controller.signal,
    });

    const data = await res.json();

    if (data.error) {
      throw new Error(
        `CAPI Fehler: ${data.error.message} (Code: ${data.error.code})`
      );
    }

    return {
      eventsReceived: data.events_received || 0,
      messages: data.messages || [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Format and hash user data for Meta's requirements.
 * All PII must be SHA256 hashed before sending.
 */
function formatUserData(userData: UserData): Record<string, unknown> {
  return {
    em: userData.email ? [hashForMeta(userData.email)] : undefined,
    ph: userData.phone ? [hashForMeta(userData.phone)] : undefined,
    fn: hashForMeta(userData.firstName),
    ln: hashForMeta(userData.lastName),
    ct: hashForMeta(userData.city),
    st: hashForMeta(userData.state),
    zp: hashForMeta(userData.zip),
    country: hashForMeta(userData.country),
    external_id: userData.externalId
      ? [hashForMeta(userData.externalId)]
      : undefined,
    client_ip_address: userData.clientIpAddress,
    client_user_agent: userData.clientUserAgent,
    fbc: userData.fbc,
    fbp: userData.fbp,
  };
}

/**
 * Test the CAPI connection with a test event.
 */
export async function testCAPIConnection(
  pixelId: string,
  accessToken: string
): Promise<{ success: boolean; message: string }> {
  try {
    const testEvent: ServerEvent = {
      eventName: "ViewContent",
      eventTime: Math.floor(Date.now() / 1000),
      userData: {
        externalId: "test_connection",
      },
      actionSource: "website",
      eventId: `test_${Date.now()}`,
    };

    // Use test_event_code for non-production testing
    const res = await fetch(`${META_API_BASE}/${pixelId}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        data: [
          {
            event_name: testEvent.eventName,
            event_time: testEvent.eventTime,
            user_data: { external_id: ["test"] },
            action_source: "website",
            event_id: testEvent.eventId,
          },
        ],
        test_event_code: `TEST_${pixelId.slice(-5)}`,
      }),
    });

    const data = await res.json();

    if (data.error) {
      return {
        success: false,
        message: `CAPI Test fehlgeschlagen: ${data.error.message}`,
      };
    }

    return {
      success: true,
      message: `CAPI verbunden. ${data.events_received || 0} Test-Event(s) empfangen.`,
    };
  } catch (error) {
    return {
      success: false,
      message: `CAPI Verbindungsfehler: ${error instanceof Error ? error.message : "Unbekannt"}`,
    };
  }
}
