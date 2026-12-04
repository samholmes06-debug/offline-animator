import { installWebApi } from './web';

// Imported first so window.api exists before any UI module reads it.
installWebApi();
