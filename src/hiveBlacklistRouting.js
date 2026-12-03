// Side-effect module, imported third in main.jsx (after the polyfills and checker
// routing), so every answer the app receives passes the @hiveio blacklist filter
// before any other module makes a call. See utils/hiveBlacklist.js.
import { Client } from '@hiveio/dhive';
import { HIVE_KNOWN_NODES } from './utils/config';
import {
  installBlacklistTransport, installBlacklistStyle, patchDhiveClient, startHiveBlacklist,
} from './utils/hiveBlacklist';

installBlacklistTransport();
patchDhiveClient(Client);
installBlacklistStyle();
// Read Hive's list on every app start; the stored or seed list applies meanwhile.
startHiveBlacklist(HIVE_KNOWN_NODES);
