// jpeg-js ships types for its index only. lib/decoder is the same decode
// function without the encoder (lib/artColor.ts imports only that).
declare module "jpeg-js/lib/decoder" {
  import { decode } from "jpeg-js";
  export default decode;
}
