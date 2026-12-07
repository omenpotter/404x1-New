// PREPARED, NOT DEPLOYED. A Base44 actor used as a single writer for wallet ownership. It lives in tools/ so nothing in this
// repository deploys it. Install only after the owner approves and Base44 has answered the actor questions in
// docs/multichain/BASE44_SUPPORT_REQUEST.md. Room id = sha-256 of the wallet address (server-chosen, never client input).
// Server code would call it as:  base44.asServiceRole.actors.WalletRegistry(roomId).claim({ player_id })   (SDK >= 0.8.62)
import { Actor, ActorError } from 'base44:runtime/actors';
import { claimWallet } from '../../base44/shared/walletRegistryLogic.ts';

export default class WalletRegistry extends Actor {
  static callable = ['claim'];
  async claim(args, { identity }) {
    if (identity.type !== 'service') throw new ActorError(403, 'server code only'); // never callable by a browser
    if (!args || typeof args.player_id !== 'string' || args.player_id.length > 64) throw new ActorError(400, 'player_id required');
    return await claimWallet(this.storage, args.player_id);
  }
}
