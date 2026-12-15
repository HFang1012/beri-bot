// Every command beri has. index.js routes to these, deploy-commands.js registers them.
import * as emoji from './emoji.js';
import * as addserver from './addserver.js';
import * as removeserver from './removeserver.js';
import * as saveemoji from './saveemoji.js';
import * as unsaveemoji from './unsaveemoji.js';
import * as pin from './pin.js';
import * as copy from './copy.js';

export const commands = [emoji, addserver, removeserver, saveemoji, unsaveemoji, pin, copy];
