# Nuestras clases (servicios, worker, actividades) se dejan enteras.
-keep class ar.garuafinito.reloj.** { *; }
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
-dontwarn org.checkerframework.**
# No probado en un reloj real: solo se achica, sin renombrar, y las librerías de Wear
# (que usan protobuf y reflexión) quedan enteras.
-dontobfuscate
-keep class androidx.wear.protolayout.** { *; }
-keep class androidx.wear.tiles.** { *; }
-keep class androidx.wear.watchface.complications.** { *; }
-keep class android.support.wearable.complications.** { *; }
-keep class androidx.work.** { *; }
-keep class androidx.room.** { *; }
