import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

const messages: Record<string, string> = {
  SameToken: "Token A and token B must be different.",
  InvalidToken: "One of these addresses is not a token contract on this chain.",
  FeeShareOutOfRange: "The fee share must be a whole percent from 1% to 50%.",
  UnsupportedFeeTier: "That fee tier is not supported.",
  PoolBPriceRequired: "Pool B does not exist yet, so it needs an opening price.",
  TooLittleReceived: "The price moved past your slippage limit. Get a new quote and try again.",
  SlippageExceeded: "The pool price moved while you were confirming. Try again.",
  NotEnoughLiquidity: "The pool does not have enough liquidity for this amount.",
  Expired: "The transaction took too long. Try again.",
  ZeroAmount: "The amount is too small.",
  PoolNotInitialized: "This pool has not been opened yet.",
  NotAKnot: "No knot from this factory exists at that address.",
  TRANSFER_FROM_FAILED: "The token transfer failed. Check your balance and approval.",
};

export function errorMessage(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You rejected the request in your wallet.";
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      const known = messages[name === "Error" ? (revert.reason ?? "") : (name ?? "")];
      if (known) return known;
      // The PoolManager wraps errors thrown inside a hook. For a swap that means it was cut short.
      if (revert.signature === "0x90bfb865") return messages.NotEnoughLiquidity;
      return `The contract rejected this: ${name ?? revert.signature ?? revert.shortMessage}.`;
    }
    if (/insufficient funds|exceeds the balance/i.test(error.message)) {
      return "Your wallet does not have enough ETH for this amount plus gas.";
    }
    return error.shortMessage;
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}
