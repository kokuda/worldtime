import { BaseApp } from "@zeppos/zml/base-app";

App(
  BaseApp({
    globalData: {},
    onCreate() {
      console.log("World Time watchface onCreate");
    },
    onDestroy() {
      console.log("World Time watchface onDestroy");
    },
  })
);
