import {wireEvents} from './actions.js';
import {startPwa} from './pwa.js';
import {load} from './store.js';
import {render} from './views/app.js';

load();
wireEvents();
render();
startPwa(render);
