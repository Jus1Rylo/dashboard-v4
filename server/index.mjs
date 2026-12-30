import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp} from './app.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const port=Number(process.env.PORT||4173);
const {server,reviewKey}=createApp(root);
server.listen(port,'127.0.0.1',()=>{
 console.log(`HUMAN REVIEW KEY (keep private, never commit): ${reviewKey}\nFIELDNOTES — repository-backed build & review workbench\nhttp://127.0.0.1:${port}/dashboard/\nRepo root: ${root}\nPress Ctrl+C to stop`);
});
