# RainNexus in OpenTV

This optional preset and its asynchronous media adapters are maintained in the hell401 fork.

Open the model manager, click **Add Provider** and select **RainNexus** before entering a key. The preset fills the OpenAI-compatible URL `https://nexus.raindroprule.com/v1`. Enter a [model API key](https://nexus.raindroprule.com/console/llm-key), save and refresh models. This adds a channel for your own account. Select it explicitly on each generation node.

* For text, choose an enabled catalog model such as `glm-5.3-flash`.
* For still images, choose `qwen-image-2.1` (1K/2K), `minimaxh3-image-tela` (up to 4K), or `moss-image` (1K text only). Reference editing accepts up to 16 local PNG, JPEG or WebP images with Qwen or MiniMax. Refer to them as `<Picture 1>` and so on. One PNG is returned per request.
* For landscape video with audio choose `minimaxh3-video-tela`. Use a prompt, a first frame, or first and last frames. Select 480p or 720p for 1–15 seconds, 1080p for 1–8 seconds. OpenTV records the accepted task for recovery. Download results promptly, as H3 links expire in about an hour.
* For speech, choose `IndexTTS-2.5` and the `xiaohe` voice. Use up to 2000 characters. The result is a WAV.

Media entries are presets. Confirm product access and prices in [RainNexus](https://nexus.raindroprule.com/documents). Stop paid work on HTTP 402. If dispatch times out, check your account before creating another task.
