import { runPreview } from "./adapter";

Page({
  data: { preview: null },
  onLoad() { this.setData({ preview: runPreview("zh") }); }
});
