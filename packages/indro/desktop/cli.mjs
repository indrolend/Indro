import { createAuthorization, executeDesktopOperation } from './adapter.mjs';
import { reconcileDesktop } from './reconcile.mjs';

const usage = 'indro desktop authorize|window inspect|control list|inspect|invoke|set-value --json';
export async function runDesktopCli(argv, out = console.log) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  try {
    if (!argv.includes('--json')) throw new Error('JSON_REQUIRED');
    if (argv[0] === 'authorize') {
      const result = createAuthorization({ pid:Number(option('--pid')), workspace:option('--workspace'), out:option('--out'),
        operations:(option('--operations') ?? 'window.inspect,control.list,control.inspect').split(','), expiresMinutes:Number(option('--expires-minutes') ?? 60) });
      out(JSON.stringify(result, null, 2)); return 0;
    }
    if (argv[0] === 'reconcile') {
      const result=reconcileDesktop({authorization:option('--authorization'),transactionId:option('--transaction-id'),target:option('--target'),width:Number(option('--width')),height:Number(option('--height')),attemptedAt:option('--attempted-at'),out:option('--out'),timeoutMs:Number(option('--timeout-ms')??5000)});
      out(JSON.stringify(result,null,2)); return result.outcome==='UNKNOWN'?2:0;
    }
    const authorization = option('--authorization'); if (!authorization) throw new Error('AUTHORIZATION_REQUIRED');
    let operation;
    if (argv[0] === 'window' && argv[1] === 'inspect') operation = 'window.inspect';
    else if (argv[0] === 'control' && argv[1] === 'list') operation = 'control.list';
    else if (argv[0] === 'control' && ['inspect','invoke','set-value','select','toggle','expand'].includes(argv[1])) operation = `control.${argv[1] === 'set-value' ? 'setValue' : argv[1]}`;
    else throw new Error('UNSUPPORTED_DESKTOP_COMMAND');
    const selector = option('--selector') ? JSON.parse(option('--selector')) : undefined;
    const result = executeDesktopOperation({ authorization, operation, selector, value:option('--value'), authorizeMutation:argv.includes('--authorize-mutation'), timeoutMs:Number(option('--timeout-ms') ?? 10000) });
    out(JSON.stringify(result, null, 2)); return ['REJECTED','UNCERTAIN'].includes(result.status) ? 2 : 0;
  } catch (error) { out(JSON.stringify({ error:error.message, usage }, null, 2)); return 1; }
}
