# Keep Hongakure's MainActivity and Capacitor SocialLogin scope interface intact under R8
-keep class com.hongakure.reader.MainActivity { *; }
-keep interface ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin { *; }
-keep class ee.forgr.capacitor.social.login.** { *; }
-keep class ee.forgr.capacitor_updater.** { *; }
