import type { MessageApi } from "naive-ui";

let _msg: MessageApi | null = null;

export function initMessage(msg: MessageApi) {
  _msg = msg;
}

export function useToast() {
  function show(message: string, type: "success" | "error" = "success") {
    if (_msg) {
      if (type === "success") _msg.success(message);
      else _msg.error(message);
      return;
    }
    console.log(message);
  }
  return { show };
}
