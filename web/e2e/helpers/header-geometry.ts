export function measureHeaderElement(element: Element) {
    const measure = (target: Element | null) => {
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      return {
        x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height,
        clientLeft: target.clientLeft, clientTop: target.clientTop,
        clientWidth: target.clientWidth, clientHeight: target.clientHeight,
        scrollLeft: target.scrollLeft, scrollTop: target.scrollTop,
        scrollWidth: target.scrollWidth, scrollHeight: target.scrollHeight,
        display: style.display, visibility: style.visibility, opacity: style.opacity,
        minWidth: style.minWidth, gridTemplateColumns: style.gridTemplateColumns,
        overflowX: style.overflowX, overflowY: style.overflowY, scrollBehavior: style.scrollBehavior,
      };
    };
    const navigation = element.querySelector(".book-shell-navigation");
    const buttons = Array.from(navigation?.querySelectorAll("button") ?? []);
    const active = document.activeElement;
    const focusedIndex = buttons.findIndex(button => button === active);
    const rail = measure(navigation);
    const focusedButton = focusedIndex < 0 ? null : measure(buttons[focusedIndex]);
    const focusedContent = (() => {
      if (focusedIndex < 0) return null;
      const button = buttons[focusedIndex];
      const bounds = (rect: DOMRect) => ({
        x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height,
      });
      // Range fragments measure the rendered text, including bare text nodes beside the SVG.
      // Never return node values, labels, titles, class names or other private attributes.
      const text = [];
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.nodeValue?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width > 0 && rect.height > 0) text.push(bounds(rect));
        }
      }
      const icons = Array.from(button.querySelectorAll("svg"), icon => bounds(icon.getBoundingClientRect()));
      const effectiveClip = {
        left: Math.max(0, visualViewport?.offsetLeft ?? 0), top: Math.max(0, visualViewport?.offsetTop ?? 0),
        right: Math.min(innerWidth, (visualViewport?.offsetLeft ?? 0) + (visualViewport?.width ?? innerWidth)),
        bottom: Math.min(innerHeight, (visualViewport?.offsetTop ?? 0) + (visualViewport?.height ?? innerHeight)),
      };
      const clippingAncestors = [];
      for (let ancestor: Element | null = button; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        const paint = /\b(paint|strict|content)\b/.test(style.contain);
        const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX) || paint;
        const clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY) || paint;
        if (!clipsX && !clipsY && (!style.clipPath || style.clipPath === "none")) continue;
        const rect = ancestor.getBoundingClientRect();
        const border = (value: string) => Number.parseFloat(value) || 0;
        // Preserve fractional padding-box bounds. clientWidth rounds to an integer, so it
        // cannot by itself explain the subpixel overrun. Record client/scroll sizes separately.
        const boundary = {
          left: rect.left + border(style.borderLeftWidth), top: rect.top + border(style.borderTopWidth),
          right: rect.right - border(style.borderRightWidth), bottom: rect.bottom - border(style.borderBottomWidth),
        };
        clippingAncestors.push({
          tag: ancestor.tagName, clipsX, clipsY, boundary,
          overflowX: style.overflowX, overflowY: style.overflowY,
          clientWidth: ancestor.clientWidth, clientHeight: ancestor.clientHeight,
          scrollWidth: ancestor.scrollWidth, scrollHeight: ancestor.scrollHeight,
          scrollLeft: ancestor.scrollLeft, scrollTop: ancestor.scrollTop,
          borderRadius: style.borderRadius, hasClipPath: Boolean(style.clipPath && style.clipPath !== "none"),
          contain: style.contain,
        });
        if (clipsX) {
          effectiveClip.left = Math.max(effectiveClip.left, boundary.left);
          effectiveClip.right = Math.min(effectiveClip.right, boundary.right);
        }
        if (clipsY) {
          effectiveClip.top = Math.max(effectiveClip.top, boundary.top);
          effectiveClip.bottom = Math.min(effectiveClip.bottom, boundary.bottom);
        }
      }
      const insets = (rect: ReturnType<typeof bounds>) => ({
        left: rect.x - effectiveClip.left, right: effectiveClip.right - rect.right,
        top: rect.y - effectiveClip.top, bottom: effectiveClip.bottom - rect.bottom,
      });
      const rect = button.getBoundingClientRect();
      // Probe inside each edge at half a device pixel; this is a sampling location, never
      // a tolerance on the strict assertions. Border radius/scrollbars/overlays are checked
      // by the browser's actual hit-testing, beyond the rectangular clip intersection.
      const dx = Math.min(rect.width / 2, 0.5 / devicePixelRatio);
      const dy = Math.min(rect.height / 2, 0.5 / devicePixelRatio);
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      const points = [
        { point: "center", x: centerX, y: centerY },
        { point: "left", x: rect.left + dx, y: centerY },
        { point: "right", x: rect.right - dx, y: centerY },
        { point: "top", x: centerX, y: rect.top + dy },
        { point: "bottom", x: centerX, y: rect.bottom - dy },
        ...text.map((box, index) => ({ point: `text-${index}`, x: box.x + box.width / 2, y: box.y + box.height / 2 })),
        ...icons.map((box, index) => ({ point: `icon-${index}`, x: box.x + box.width / 2, y: box.y + box.height / 2 })),
      ];
      const hitTests = points.map(point => {
        const hit = document.elementFromPoint(point.x, point.y);
        return { ...point,
          withinClip: point.x >= effectiveClip.left && point.x < effectiveClip.right && point.y >= effectiveClip.top && point.y < effectiveClip.bottom,
          hitsControl: Boolean(hit && button.contains(hit)), hitTag: hit?.tagName ?? null,
        };
      });
      const style = getComputedStyle(button);
      const outlineExtent = Math.max(0, (Number.parseFloat(style.outlineWidth) || 0) + (Number.parseFloat(style.outlineOffset) || 0));
      const buttonInsets = insets(bounds(rect));
      const outlineInsets = {
        left: buttonInsets.left - outlineExtent, right: buttonInsets.right - outlineExtent,
        top: buttonInsets.top - outlineExtent, bottom: buttonInsets.bottom - outlineExtent,
      };
      return { text, icons, effectiveClip, clippingAncestors, textInsets: text.map(insets), iconInsets: icons.map(insets), hitTests,
        outline: { width: style.outlineWidth, offset: style.outlineOffset, style: style.outlineStyle },
        outlineInsets,
      };
    })();
    return {
      viewport: {
        width: innerWidth, height: innerHeight, devicePixelRatio,
        clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth,
        scrollX, scrollY, visualWidth: visualViewport?.width, visualHeight: visualViewport?.height,
        visualScale: visualViewport?.scale,
      },
      shielded: document.documentElement.classList.contains("session-shield"),
      focus: { documentHasFocus: document.hasFocus(), tag: active?.tagName, navigationIndex: focusedIndex },
      focusedButton,
      focusedContent,
      // Signed insets expose even subpixel clipping. No rounding or tolerance is applied to the verdict.
      focusedInsets: rail && focusedButton ? {
        left: focusedButton.x - rail.x, right: rail.right - focusedButton.right,
        top: focusedButton.y - rail.y, bottom: rail.bottom - focusedButton.bottom,
      } : null,
      scrollport: rail ? {
        x: rail.x + rail.clientLeft, y: rail.y + rail.clientTop,
        width: rail.clientWidth, height: rail.clientHeight,
        maxScrollLeft: rail.scrollWidth - rail.clientWidth,
      } : null,
      protectedRoot: measure(element.closest("[data-session-protected]")),
      header: measure(element),
      context: measure(element.querySelector(".book-shell-context")),
      breadcrumb: measure(element.querySelector(".book-shell-context nav")),
      title: measure(element.querySelector("h1")),
      navigation: rail,
      track: measure(element.querySelector(".book-shell-navigation-track")),
      controls: buttons.map(button => ({ ...measure(button), focused: button === active })),
      actions: measure(element.querySelector(".book-shell-actions")),
      exportControl: measure(element.querySelector(".book-shell-export button")),
      accountControl: measure(element.querySelector(".book-shell-actions [aria-label^='Conta de ']")),
    };
}
