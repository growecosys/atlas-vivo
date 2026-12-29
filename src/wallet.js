import { initWaaP } from '@human.tech/waap-sdk/evm';

let provider;
export function waap() {
  provider ??= initWaaP({
    config:{authenticationMethods:['email','social']},
    project:{name:'Atlas Vivo'},
  });
  return provider;
}
