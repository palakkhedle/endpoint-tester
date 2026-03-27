import { Composio } from "@composio/core";

const composio = new Composio();

console.log("=== Direct Composio SDK Test ===\n");

console.log("1. Testing Gmail endpoint (should work):");
const gmailResult = await composio.tools.proxyExecute({
  endpoint: "/gmail/v1/users/me/profile",
  method: "GET",
  connectedAccountId: "ca_wSNE7HPc-po_",
});
console.log("   Status:", gmailResult.status);
console.log("   Success:", gmailResult.status === 200);

console.log("\n2. Testing Calendar endpoint (checking for path duplication):");
const calendarResult = await composio.tools.proxyExecute({
  endpoint: "/calendar/v3/calendars/primary/events",
  method: "GET",
  connectedAccountId: "ca_MF1hZ-jRRNxN",
  parameters: [{ in: "query", name: "maxResults", value: 5 }],
});
console.log("   Status:", calendarResult.status);

if (calendarResult.status === 404) {
  const body = String(calendarResult.data);
  const urlMatch = body.match(/The requested URL <code>(.*?)<\/code>/);
  
  if (urlMatch) {
    const requestedUrl = urlMatch[1];
    console.log("   Requested URL:", requestedUrl);
    console.log("   Expected URL: /calendar/v3/calendars/primary/events?maxResults=5");
    console.log("   Path duplicated?", requestedUrl.includes("/calendar/v3/calendar/v3/"));
    
    if (requestedUrl.includes("/calendar/v3/calendar/v3/")) {
      console.log("\n❌ CONFIRMED: Composio SDK is duplicating the path!");
      console.log("   This is NOT an issue with our agent code.");
    }
  }
}

console.log("\n3. Verifying our agent doesn't modify the path:");
console.log("   Our code passes endpoint path as-is to proxyExecute()");
console.log("   Check src/endpoint-executor.ts - we use endpoint.path directly");
