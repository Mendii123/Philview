let _pending = false;

export const otpGate = {
  get pending() { return _pending; },
  set pending(v: boolean) { _pending = v; },
};
