# Test Results Summary

## Overall Results
- **Total Endpoints**: 16
- **Valid**: 6 (37.5%)
- **Invalid**: 8 (50%)
- **Error**: 2 (12.5%)
- **Insufficient Scopes**: 0

## Valid Endpoints ✅
1. GMAIL_LIST_MESSAGES - Successfully lists messages
2. GMAIL_SEND_MESSAGE - Successfully sends email
3. GMAIL_LIST_LABELS - Successfully lists labels
4. GMAIL_GET_PROFILE - Successfully gets profile
5. GMAIL_CREATE_DRAFT - Successfully creates draft
6. GMAIL_LIST_THREADS - Successfully lists threads

## Invalid Endpoints ❌
1. GMAIL_LIST_FOLDERS - Fake endpoint (Gmail uses labels, not folders)
2. GMAIL_ARCHIVE_MESSAGE - Fake endpoint (not a real Gmail API endpoint)
3. GOOGLECALENDAR_LIST_EVENTS - Path duplication issue in Composio SDK
4. GOOGLECALENDAR_CREATE_EVENT - Path duplication issue in Composio SDK
5. GOOGLECALENDAR_LIST_CALENDARS - Path duplication issue in Composio SDK
6. GOOGLECALENDAR_LIST_REMINDERS - Fake endpoint (not a real Calendar API endpoint)
7. GOOGLECALENDAR_GET_EVENT - Path duplication issue + dependency on CREATE_EVENT
8. GOOGLECALENDAR_DELETE_EVENT - Path duplication issue + dependency on CREATE_EVENT

## Error Endpoints 🔧
1. GMAIL_GET_MESSAGE - Could not resolve messageId (dependency issue)
2. GMAIL_TRASH_MESSAGE - Could not resolve messageId (dependency issue)

## Notes
- Gmail endpoints work correctly
- Calendar endpoints fail due to Composio SDK path duplication bug (`/calendar/v3/calendar/v3/`)
- Agent correctly classifies 404 responses as `invalid_endpoint`
- Dependency resolution working but needs valid data from list endpoints
- No scope/permission issues detected
