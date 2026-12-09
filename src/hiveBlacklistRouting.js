// Side-effect module, imported third in main.jsx (after the polyfills and checker
// routing), so every answer the app receives passes the @hiveio blacklist filter
// before any other module makes a call. See utils/hiveBlacklist.js.
import { Client } from '@hiveio/dhive';
import { CHECKER_URL } from './utils/config';
import {
  installBlacklistTransport, installBlacklistStyle, patchDhiveClient, startHiveBlacklist,
} from './utils/hiveBlacklist';

installBlacklistTransport();
patchDhiveClient(Client);
installBlacklistStyle();
// Read the list from the checker on every app start (never from a Hive node); the
// stored or seed list applies meanwhile.
startHiveBlacklist(CHECKER_URL);
