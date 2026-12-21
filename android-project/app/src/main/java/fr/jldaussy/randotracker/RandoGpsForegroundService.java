package fr.jldaussy.randotracker;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.eclipse.paho.client.mqttv3.IMqttDeliveryToken;
import org.eclipse.paho.client.mqttv3.MqttCallback;
import org.eclipse.paho.client.mqttv3.MqttClient;
import org.eclipse.paho.client.mqttv3.MqttConnectOptions;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;
import org.json.JSONArray;
import org.json.JSONObject;

public class RandoGpsForegroundService extends Service {
    public static final String CHANNEL_ID = "rando_gps_tracking_channel";
    public static final String MESSAGE_CHANNEL_ID = "rando_messages_alerts_v3";
    public static final int NOTIFICATION_ID = 2026;
    public static final String PREFS_NAME = "randotracker_config";
    public static final String ACTION_STOP_SERVICE = "fr.jldaussy.randotracker.ACTION_STOP_SERVICE";
    public static final float MAX_RECORDING_ACCURACY_METERS = 25.0f;
    public static final double MAX_RECORDING_SPEED_MPS = 6.5;
    private static final String RECORD_FILE_NAME = "native_recorded_points.jsonl";
    private static final Object RECORD_LOCK = new Object();
    private static volatile RandoGpsForegroundService activeInstance = null;
    
    private static volatile String activeRoom = "RANDO-2026";
    private static volatile String activeUserId = "";
    private static volatile String activeUserName = "Randonneur";
    private static volatile String activeUserRole = "Randonneur";
    private static volatile String activeUserColor = "#059669";
    private static volatile String activeUserIcon = "🥾";
    private static volatile boolean activeIsSos = false;
    private static volatile boolean nativeRecordingActive = false;
    private static volatile boolean nativeRecordingPaused = false;
    private static volatile boolean pendingNewSegment = false;
    private static volatile double lastRecLat = Double.NaN;
    private static volatile double lastRecLon = Double.NaN;
    private static volatile long lastRecTime = 0L;

    public static final long MAX_TRACKING_DURATION_MS = 8 * 3600 * 1000L; // Arrêt forcé garanti après 8 heures
    private long trackingStartTime = 0L;
    private final android.os.Handler autoStopHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable autoStopRunnable = new Runnable() {
        @Override
        public void run() {
            stopForeground(true);
            stopSelf();
        }
    };

    private LocationManager locationManager;
    private PowerManager.WakeLock wakeLock;
    private LocationListener locationListener;
    private Object nativeAltitudeConverter = null;
    private long currentGpsInterval = -1L;
    private float currentGpsMinDistance = -1.0f;
    private boolean locationUpdatesRegistered = false;
    private MqttClient mqttClient;
    private MqttCallback nativeMqttCallback;
    private long lastNativeBroadcastTime = 0L;
    private long lastGpsFixTime = 0L;
    private double lastBroadcastLat = Double.NaN;
    private double lastBroadcastLon = Double.NaN;
    private int currentBrokerIndex = 0;
    private static final String[] MQTT_BROKERS = new String[]{
        "tcp://broker.emqx.io:1883",
        "tcp://broker.hivemq.com:1883"
    };
    private final ExecutorService networkExecutor = Executors.newSingleThreadExecutor();

    public static String sanitizeRoomCodeNative(String rawRoom) {
        if (rawRoom == null) return "";
        String s = rawRoom.trim().toUpperCase(Locale.ROOT);
        if (s.isEmpty()) return "";
        try {
            s = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        } catch (Exception ignored) {}
        return s.replaceAll("[^A-Z0-9_-]", "_");
    }

    public static void updateSessionConfig(Context context, String room, String userId, String name, String role, String color, String icon, boolean isSos) {
        if (room != null && !room.trim().isEmpty()) {
            String sanitized = sanitizeRoomCodeNative(room);
            if (!sanitized.isEmpty()) activeRoom = sanitized;
        }
        if (userId != null && !userId.trim().isEmpty()) activeUserId = userId.trim();
        if (name != null && !name.trim().isEmpty()) activeUserName = name.trim();
        if (role != null && !role.trim().isEmpty()) activeUserRole = role.trim();
        if (color != null && !color.trim().isEmpty()) activeUserColor = color.trim();
        if (icon != null && !icon.trim().isEmpty()) activeUserIcon = icon.trim();
        boolean prevSos = activeIsSos;
        activeIsSos = isSos;

        if (context != null) {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                SharedPreferences.Editor ed = prefs.edit();
                if (room != null && !room.trim().isEmpty()) ed.putString("room", activeRoom);
                if (userId != null && !userId.trim().isEmpty()) ed.putString("userId", activeUserId);
                if (name != null && !name.trim().isEmpty()) ed.putString("name", activeUserName);
                if (role != null && !role.trim().isEmpty()) ed.putString("role", activeUserRole);
                if (color != null && !color.trim().isEmpty()) ed.putString("color", activeUserColor);
                if (icon != null && !icon.trim().isEmpty()) ed.putString("icon", activeUserIcon);
                ed.putBoolean("isSos", activeIsSos);
                ed.apply();
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
        if (prevSos != activeIsSos) {
            RandoGpsForegroundService inst = activeInstance;
            if (inst != null) {
                inst.refreshLocationUpdatesAsync();
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        trackingStartTime = System.currentTimeMillis();
        autoStopHandler.postDelayed(autoStopRunnable, MAX_TRACKING_DURATION_MS);
        loadSavedConfig();
        createNotificationChannels();
        startForegroundTracking();
        acquirePartialWakeLock();
        initNativeLocationListener();
        initMqttListener();
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
               ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void loadSavedConfig() {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String rawSavedRoom = prefs.getString("room", "RANDO-2026");
            String sanitizedSaved = sanitizeRoomCodeNative(rawSavedRoom);
            activeRoom = sanitizedSaved.isEmpty() ? "RANDO-2026" : sanitizedSaved;
            activeUserId = prefs.getString("userId", "");
            if (activeUserId.isEmpty()) {
                activeUserId = "user_droid_" + (System.currentTimeMillis() % 10000);
                prefs.edit().putString("userId", activeUserId).apply();
            }
            activeUserName = prefs.getString("name", "Randonneur");
            activeUserRole = prefs.getString("role", "Randonneur");
            activeUserColor = prefs.getString("color", "#059669");
            activeUserIcon = prefs.getString("icon", "🥾");
            activeIsSos = prefs.getBoolean("isSos", false);
            nativeRecordingActive = prefs.getBoolean("recActive", false);
            nativeRecordingPaused = prefs.getBoolean("recPaused", false);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public static void setNativeRecordingState(Context context, boolean active, boolean paused) {
        boolean wasActive = nativeRecordingActive;
        boolean wasPaused = nativeRecordingPaused;
        nativeRecordingActive = active;
        nativeRecordingPaused = paused;
        if (active && !paused && (!wasActive || wasPaused) && !Double.isNaN(lastRecLat)) {
            pendingNewSegment = true;
        }
        if (!active) {
            lastRecLat = Double.NaN;
            lastRecLon = Double.NaN;
            lastRecTime = 0L;
            pendingNewSegment = false;
        }
        if (context != null) {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                    .putBoolean("recActive", active)
                    .putBoolean("recPaused", paused)
                    .apply();
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
        RandoGpsForegroundService inst = activeInstance;
        if (inst != null) {
            inst.refreshLocationUpdatesAsync();
        }
    }

    public static void clearNativeRecordedPoints(Context context) {
        synchronized (RECORD_LOCK) {
            lastRecLat = Double.NaN;
            lastRecLon = Double.NaN;
            lastRecTime = 0L;
            pendingNewSegment = false;
            if (context != null) {
                try {
                    File file = new File(context.getFilesDir(), RECORD_FILE_NAME);
                    if (file.exists()) {
                        file.delete();
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            }
        }
    }

    public static String getNativeRecordedPointsJson(Context context) {
        synchronized (RECORD_LOCK) {
            JSONArray arr = new JSONArray();
            if (context == null) return "[]";
            File file = new File(context.getFilesDir(), RECORD_FILE_NAME);
            if (!file.exists()) return "[]";
            BufferedReader reader = null;
            try {
                reader = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8));
                String line;
                while ((line = reader.readLine()) != null) {
                    String trimmed = line.trim();
                    if (trimmed.isEmpty()) continue;
                    try {
                        arr.put(new JSONObject(trimmed));
                        if (arr.length() >= 25000) break;
                    } catch (Exception ignored) {}
                }
            } catch (Exception e) {
                e.printStackTrace();
            } finally {
                if (reader != null) {
                    try { reader.close(); } catch (Exception ignored) {}
                }
            }
            return arr.toString();
        }
    }

    private void recordNativeLocationPoint(Location loc) {
        if (!nativeRecordingActive || nativeRecordingPaused || loc == null) return;
        // Enregistrement GPX 100% satellite GPS uniquement (exclusion totale Wi-Fi/4G NETWORK_PROVIDER)
        if (!LocationManager.GPS_PROVIDER.equals(loc.getProvider())) {
            return;
        }
        if (!loc.hasAccuracy() || loc.getAccuracy() <= 0f || loc.getAccuracy() > MAX_RECORDING_ACCURACY_METERS) {
            return;
        }
        double lat = loc.getLatitude();
        double lon = loc.getLongitude();
        if (Double.isNaN(lat) || Double.isNaN(lon) || (lat == 0.0 && lon == 0.0)) return;

        long now = loc.getTime() > 0L ? loc.getTime() : System.currentTimeMillis();
        synchronized (RECORD_LOCK) {
            boolean isSegStart = pendingNewSegment;
            if (!isSegStart && !Double.isNaN(lastRecLat) && !Double.isNaN(lastRecLon)) {
                float[] res = new float[1];
                Location.distanceBetween(lastRecLat, lastRecLon, lat, lon, res);
                float distM = res[0];
                // Pas adaptatif selon la précision courante pour limiter la dérive en ville
                float minStepM = Math.max(4.0f, loc.getAccuracy() * 0.45f);
                if (distM < minStepM) {
                    return;
                }
                // Anti-gribouillis à l'arrêt
                if (loc.hasSpeed() && loc.getSpeed() < 0.35f && distM < Math.max(10.0f, loc.getAccuracy() * 0.85f)) {
                    return;
                }
                double dtSec = (now - lastRecTime) / 1000.0;
                if (lastRecTime > 0L && dtSec > 0.0 && dtSec < 120.0 && (distM / dtSec) > MAX_RECORDING_SPEED_MPS) {
                    return;
                }
            }

            try {
                JSONObject ptObj = new JSONObject();
                ptObj.put("lat", lat);
                ptObj.put("lon", lon);
                if (loc.hasAltitude()) {
                    double eleMeters = loc.getAltitude();
                    boolean isMsl = false;
                    if (Build.VERSION.SDK_INT >= 34) {
                        try {
                            if (!loc.hasMslAltitude()) {
                                if (nativeAltitudeConverter == null) {
                                    nativeAltitudeConverter = new android.location.altitude.AltitudeConverter();
                                }
                                ((android.location.altitude.AltitudeConverter) nativeAltitudeConverter)
                                    .addMslAltitudeToLocation(getApplicationContext(), loc);
                            }
                            if (loc.hasMslAltitude()) {
                                eleMeters = loc.getMslAltitudeMeters();
                                isMsl = true;
                            }
                        } catch (Exception ignored) {}
                    }
                    ptObj.put("ele", Math.round(eleMeters * 10.0) / 10.0);
                    ptObj.put("msl", isMsl);
                } else {
                    ptObj.put("ele", JSONObject.NULL);
                    ptObj.put("msl", false);
                }
                if (isSegStart) {
                    ptObj.put("seg", true);
                    pendingNewSegment = false;
                }
                ptObj.put("time", now);
                ptObj.put("acc", Math.round(loc.getAccuracy() * 10.0) / 10.0);

                File file = new File(getApplicationContext().getFilesDir(), RECORD_FILE_NAME);
                try (FileOutputStream fos = new FileOutputStream(file, true)) {
                    fos.write((ptObj.toString() + "\n").getBytes(StandardCharsets.UTF_8));
                    fos.flush();
                }
                lastRecLat = lat;
                lastRecLon = lon;
                lastRecTime = now;
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;

            // 1. Canal GPS basse priorité (suivi passif continu)
            NotificationChannel trackingChannel = new NotificationChannel(
                CHANNEL_ID,
                "Suivi GPS RandoTracker",
                NotificationManager.IMPORTANCE_LOW
            );
            trackingChannel.setDescription("Maintient le suivi GPS actif dans la poche écran éteint");
            trackingChannel.setShowBadge(false);
            trackingChannel.enableVibration(false);
            trackingChannel.enableLights(false);
            manager.createNotificationChannel(trackingChannel);

            // 2. Canal Messages & Alertes Haute Priorité (Réveil montre Garmin/WearOS & écran verrouillé)
            NotificationChannel msgChannel = new NotificationChannel(
                MESSAGE_CHANNEL_ID,
                "Messages & Alertes Groupe",
                NotificationManager.IMPORTANCE_HIGH
            );
            msgChannel.setDescription("Notifications prioritaires pour réveil de l'écran et des montres connectées");
            msgChannel.setShowBadge(true);
            msgChannel.enableVibration(true);
            msgChannel.setVibrationPattern(new long[]{0, 350, 150, 350, 150, 350});
            msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

            Uri defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttr = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                .build();
            msgChannel.setSound(defaultSoundUri, audioAttr);

            manager.createNotificationChannel(msgChannel);
        }
    }

    private void startForegroundTracking() {
        Intent launchIntent = new Intent(this, RandoMainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, flags);

        // Bouton Arrêter le suivi directement dans la notification
        Intent stopIntent = new Intent(this, RandoGpsForegroundService.class);
        stopIntent.setAction(ACTION_STOP_SERVICE);
        PendingIntent stopPendingIntent = PendingIntent.getService(this, 101, stopIntent, flags);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("🥾 RandoTracker • Suivi GPS actif")
            .setContentText("Position partagée en direct (écran allumé ou éteint en poche)")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "🛑 Arrêter le suivi", stopPendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && hasLocationPermission()) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (Exception ex) {
                ex.printStackTrace();
            }
        }
    }

    public static void showNativeNotification(Context context, String title, String body, String type, String sender) {
        if (context == null) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        // Réveil physique de l'écran pour avertir le marcheur même écran verrouillé en poche
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                PowerManager.WakeLock screenWake = pm.newWakeLock(
                    PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                    "RandoTracker::ScreenWakeAlert"
                );
                screenWake.acquire(4000L);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

        Intent fullScreenIntent = new Intent(context, RandoMainActivity.class);
        fullScreenIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        int uniqueReqCode = (int) (System.currentTimeMillis() % 100000);
        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(context, uniqueReqCode, fullScreenIntent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, MESSAGE_CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setSmallIcon(R.mipmap.ic_launcher)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setNumber(1)
            .setDefaults(Notification.DEFAULT_ALL)
            .setContentIntent(fullScreenPendingIntent)
            .setVibrate(new long[]{0, 350, 150, 350, 150, 350});

        manager.notify(uniqueReqCode, builder.build());
    }

    private void acquirePartialWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RandoTracker::NativeGpsWakeLock");
                wakeLock.acquire(12 * 3600 * 1000L);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void initNativeLocationListener() {
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (locationManager == null) return;

        locationListener = new LocationListener() {
            @Override
            public void onLocationChanged(final Location location) {
                if (location != null) {
                    networkExecutor.execute(new Runnable() {
                        @Override
                        public void run() {
                            recordNativeLocationPoint(location);
                            broadcastNativeLocation(location);
                        }
                    });
                }
            }
            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}
            @Override
            public void onProviderEnabled(String provider) {}
            @Override
            public void onProviderDisabled(String provider) {}
        };

        configureLocationUpdates();
    }

    private void refreshLocationUpdatesAsync() {
        autoStopHandler.post(new Runnable() {
            @Override
            public void run() {
                configureLocationUpdates();
            }
        });
    }

    private synchronized void configureLocationUpdates() {
        if (locationManager == null || locationListener == null || !hasLocationPermission()) return;
        boolean highPrecisionRec = nativeRecordingActive && !nativeRecordingPaused;
        // Cadence dédiée 2s / 0m uniquement en enregistrement actif (évite le décrochage GNSS entre immeubles)
        long gpsInterval = highPrecisionRec ? 2000L : (activeIsSos ? 3500L : 8000L);
        float minDistance = (highPrecisionRec || activeIsSos) ? 0.0f : 8.0f;
        if (locationUpdatesRegistered && currentGpsInterval == gpsInterval && currentGpsMinDistance == minDistance) {
            return;
        }
        try {
            try { locationManager.removeUpdates(locationListener); } catch (Exception ignored) {}
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, gpsInterval, minDistance, locationListener, android.os.Looper.getMainLooper());
            }
            // NETWORK_PROVIDER conservé uniquement en secours partage groupe (jamais enregistré dans le GPX)
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 45000L, 0.0f, locationListener, android.os.Looper.getMainLooper());
            }
            currentGpsInterval = gpsInterval;
            currentGpsMinDistance = minDistance;
            locationUpdatesRegistered = true;
        } catch (SecurityException se) {
            se.printStackTrace();
        }
    }

    private void broadcastNativeLocation(Location loc) {
        if (loc == null) return;
        long now = System.currentTimeMillis();
        if (LocationManager.GPS_PROVIDER.equals(loc.getProvider())) {
            lastGpsFixTime = now;
        } else if (LocationManager.NETWORK_PROVIDER.equals(loc.getProvider())) {
            if (loc.hasAccuracy() && loc.getAccuracy() > 150.0f) {
                return;
            }
            if (lastGpsFixTime > 0L && (now - lastGpsFixTime < 90000L)) {
                return;
            }
        }
        String sanitizedRoom = sanitizeRoomCodeNative(activeRoom);
        if (sanitizedRoom.isEmpty()) sanitizedRoom = "RANDO-2026";
        String userId = (activeUserId != null && !activeUserId.trim().isEmpty()) ? activeUserId.trim() : "user_droid";
        String userName = (activeUserName != null && !activeUserName.trim().isEmpty()) ? activeUserName.trim() : "Randonneur";

        if (trackingStartTime > 0L && (now - trackingStartTime >= MAX_TRACKING_DURATION_MS)) {
            stopForeground(true);
            stopSelf();
            return;
        }

        float speedKmh = loc.hasSpeed() ? (loc.getSpeed() * 3.6f) : 0f;
        float movedM = 0f;
        if (!Double.isNaN(lastBroadcastLat) && !Double.isNaN(lastBroadcastLon)) {
            float[] res = new float[1];
            Location.distanceBetween(lastBroadcastLat, lastBroadcastLon, loc.getLatitude(), loc.getLongitude(), res);
            movedM = res[0];
        }
        boolean hasSignificantMove = Double.isNaN(lastBroadcastLat) || movedM >= 12.0f;
        long minInterval = (speedKmh < 0.8f && !activeIsSos) ? 40000L : 3500L;
        if (hasSignificantMove && !activeIsSos) {
            minInterval = Math.min(minInterval, 5000L);
        }
        if (now - lastNativeBroadcastTime < minInterval) {
            return;
        }

        try {
            ensureMqttConnected();
            if (mqttClient != null && mqttClient.isConnected()) {
                String topic = "randotracker/v1/rooms/" + sanitizedRoom + "/events";

                JSONObject userObj = new JSONObject();
                userObj.put("id", userId);
                userObj.put("name", userName);
                userObj.put("role", activeUserRole);
                userObj.put("color", activeUserColor);
                userObj.put("icon", activeUserIcon);
                userObj.put("lat", loc.getLatitude());
                userObj.put("lon", loc.getLongitude());
                double broadcastEle = 0.0;
                if (Build.VERSION.SDK_INT >= 34 && loc.hasMslAltitude()) {
                    broadcastEle = loc.getMslAltitudeMeters();
                } else if (loc.hasAltitude()) {
                    broadcastEle = loc.getAltitude();
                }
                userObj.put("ele", broadcastEle);
                userObj.put("speed", (double) speedKmh);
                userObj.put("heading", (double) (loc.hasBearing() ? loc.getBearing() : 0.0f));
                userObj.put("battery", getNativeBatteryLevel());
                userObj.put("accuracy", (double) (loc.hasAccuracy() ? loc.getAccuracy() : 5.0f));
                userObj.put("lastSeen", now);
                userObj.put("isSos", activeIsSos);

                JSONObject payload = new JSONObject();
                payload.put("type", "update_position");
                payload.put("user", userObj);
                payload.put("senderId", userId);
                payload.put("room", sanitizedRoom);
                payload.put("timestamp", now);

                MqttMessage mqttMsg = new MqttMessage(payload.toString().getBytes(StandardCharsets.UTF_8));
                mqttMsg.setQos(0);
                mqttClient.publish(topic, mqttMsg);
                lastNativeBroadcastTime = now;
                lastBroadcastLat = loc.getLatitude();
                lastBroadcastLon = loc.getLongitude();
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private int getNativeBatteryLevel() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            }
        } catch (Exception e) {}
        return 90;
    }

    private synchronized void ensureMqttConnected() {
        for (int attempt = 0; attempt < MQTT_BROKERS.length; attempt++) {
            int idx = (currentBrokerIndex + attempt) % MQTT_BROKERS.length;
            String broker = MQTT_BROKERS[idx];
            try {
                if (mqttClient != null && !mqttClient.isConnected() && !broker.equals(mqttClient.getServerURI())) {
                    try { mqttClient.close(); } catch (Exception ignored) {}
                    mqttClient = null;
                }
                if (mqttClient == null) {
                    String clientId = "RandoTracker_Native_" + (activeUserId.isEmpty() ? "gen" : activeUserId) + "_" + (System.currentTimeMillis() % 100000);
                    mqttClient = new MqttClient(broker, clientId, new MemoryPersistence());
                    if (nativeMqttCallback != null) {
                        mqttClient.setCallback(nativeMqttCallback);
                    }
                }
                if (!mqttClient.isConnected()) {
                    MqttConnectOptions connOpts = new MqttConnectOptions();
                    connOpts.setCleanSession(true);
                    connOpts.setAutomaticReconnect(true);
                    connOpts.setConnectionTimeout(8);
                    connOpts.setKeepAliveInterval(20);
                    mqttClient.connect(connOpts);
                    mqttClient.subscribe("randotracker/v1/rooms/+/events", 1);
                    mqttClient.subscribe("randotracker/+/broadcast_announcement", 1);
                }
                if (mqttClient.isConnected()) {
                    currentBrokerIndex = idx;
                    return;
                }
            } catch (Exception e) {
                try { if (mqttClient != null) mqttClient.close(); } catch (Exception ignored) {}
                mqttClient = null;
            }
        }
    }

    private void initMqttListener() {
        nativeMqttCallback = new MqttCallback() {
            @Override
            public void connectionLost(Throwable cause) {}

            @Override
            public void messageArrived(String topic, MqttMessage message) throws Exception {
                try {
                    if (topic != null && (topic.contains("broadcast_announcement") || topic.contains("/events"))) {
                        String payload = new String(message.getPayload(), StandardCharsets.UTF_8);
                        if (payload.contains("broadcast_announcement") || payload.contains("group_sos_alert")) {
                            String author = "Groupe";
                            String text = payload;
                            String role = "Randonneur";
                            String type = "announcement";

                            try {
                                JSONObject obj = new JSONObject(payload);
                                if (obj.has("author")) author = obj.getString("author");
                                if (obj.has("text")) text = obj.getString("text");
                                if (obj.has("role")) role = obj.getString("role");
                                if (obj.has("type")) type = obj.getString("type");
                            } catch (Exception parseEx) {}

                            String title = "📢 Message de " + author + (role.isEmpty() ? "" : " (" + role + ")");
                            if ("group_sos_alert".equals(type)) {
                                title = "🚨 ALERTE SOS GROUPE • " + author;
                            }
                            showNativeNotification(getApplicationContext(), title, text, type, author);
                        }
                    }
                } catch (Exception ex) {
                    ex.printStackTrace();
                }
            }

            @Override
            public void deliveryComplete(IMqttDeliveryToken token) {}
        };
        networkExecutor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    ensureMqttConnected();
                    if (mqttClient != null && nativeMqttCallback != null) {
                        mqttClient.setCallback(nativeMqttCallback);
                    }
                } catch (Exception e) {
                    // MQTT optionnel pour bridge
                }
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_SERVICE.equals(intent.getAction())) {
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        configureLocationUpdates();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        activeInstance = null;
        locationUpdatesRegistered = false;
        currentGpsInterval = -1L;
        currentGpsMinDistance = -1.0f;
        if (autoStopHandler != null && autoStopRunnable != null) {
            autoStopHandler.removeCallbacks(autoStopRunnable);
        }
        if (locationManager != null && locationListener != null) {
            try { locationManager.removeUpdates(locationListener); } catch (Exception e) {}
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception e) {}
        }
        networkExecutor.execute(new Runnable() {
            @Override
            public void run() {
                if (mqttClient != null) {
                    try { mqttClient.disconnect(); } catch (Exception e) {}
                }
            }
        });
        networkExecutor.shutdown();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
