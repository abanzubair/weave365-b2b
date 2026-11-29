/**
 * Cloudflare Cron Worker that triggers Weave365's API subscription
 * renewal reminder check once daily (04:00 UTC / 09:30 IST).
 */
export default {
  async scheduled(controller, env, ctx) {
    const targetUrl = env.TARGET_URL || "https://www.weave365.com/api/developer/cron-renewal-reminders";
    if (!env.CRON_SECRET) {
      console.error(JSON.stringify({
        event: "renewal_cron_misconfigured",
        cron: controller.cron,
        error: "CRON_SECRET secret binding is missing",
      }));
      throw new Error("CRON_SECRET secret binding is missing");
    }

    const response = await fetch(targetUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.CRON_SECRET}`,
        "User-Agent": "weave365-renewal-cron/1.0",
      },
    });

    const rawBody = await response.text();
    const preview = rawBody.slice(0, 1000);

    if (!response.ok) {
      console.error(JSON.stringify({
        event: "renewal_cron_failed",
        cron: controller.cron,
        status: response.status,
        body: preview,
      }));
      throw new Error(`Renewal cron endpoint returned HTTP ${response.status}`);
    }

    let parsed = null;
    try {
      parsed = JSON.parse(preview);
    } catch {
      parsed = preview;
    }

    if (parsed && typeof parsed === "object" && parsed.result?.error) {
      console.error(JSON.stringify({
        event: "renewal_cron_app_error",
        cron: controller.cron,
        status: response.status,
        result: parsed.result,
      }));
      throw new Error(`Renewal cron endpoint reported error: ${parsed.result.error}`);
    }

    console.log(JSON.stringify({
      event: "renewal_cron_succeeded",
      cron: controller.cron,
      scheduledTime: controller.scheduledTime,
      status: response.status,
      result: parsed?.result ?? parsed,
    }));
  },

  async fetch() {
    return new Response("Not Found", { status: 404 });
  },
};
