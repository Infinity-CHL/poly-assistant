export const widget = `
  window.turnstile = {
    render: (host, opts) => {
      const current = document.createElement('span');
      current.dataset.captchaWidget = opts.theme + ':' + opts.language;
      current.dataset.testSitekey = opts.sitekey;
      current.dataset.captchaAppearance = opts.appearance;
      current.dataset.captchaSize = opts.size;
      current.style.display = 'block';
      current.style.height = (opts.size === 'compact' ? 140 : 65) + 'px';
      current.style.width = opts.size === 'compact' ? '150px' : '100%';
      host.append(current);
      window.fixtureCaptcha = {
        ...opts,
        callback(token) {
          // interaction-only leaves no visible challenge after verification.
          if (opts.appearance === 'interaction-only') current.style.height = '0px';
          opts.callback(token);
        },
      };
      window.fixtureCaptchaCount = (window.fixtureCaptchaCount || 0) + 1;
      current.dataset.captchaAttempt = String(window.fixtureCaptchaCount);
      return 'widget-' + window.fixtureCaptchaCount;
    },
    remove: () => document.querySelector('[data-captcha-widget]')?.remove(),
  };
  window[new URL(document.currentScript.src).searchParams.get('onload')]?.();
`
