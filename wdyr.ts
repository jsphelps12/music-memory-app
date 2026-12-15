/// <reference types="@welldone-software/why-did-you-render" />
import React from "react";

// Trial branch: off unless asked for; on RN 0.88 it throws a render error in dev.
if (__DEV__ && process.env.EXPO_PUBLIC_WDYR === "1") {
  const whyDidYouRender = require("@welldone-software/why-did-you-render");
  whyDidYouRender(React, {
    trackAllPureComponents: true,
    logOnDifferentValues: true,
  });
}
