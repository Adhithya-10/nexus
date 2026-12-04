// Transient analysis worker: receives one TranRequest, posts progress and one done/error message.
import { handleTranRequest, type TranMessage, type TranRequest } from "@/lib/nexus/sim/tran-run";

const scope = self as unknown as { onmessage: ((e: MessageEvent<TranRequest>) => void) | null; postMessage: (m: TranMessage, transfer?: Transferable[]) => void };

scope.onmessage = (e) => {
  handleTranRequest(e.data, (m, transfer) => scope.postMessage(m, transfer ?? []));
};
