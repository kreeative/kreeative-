package com.jehre.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** A file made by the page (her orders in CSV, a file received by a form), saved in the phone's downloads. */
@CapacitorPlugin(name = "JehreFiles")
public class JehreFiles extends Plugin {

    static void say(Context context, String text) {
        Toast.makeText(context, text, Toast.LENGTH_LONG).show();
    }

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data", "");
        String type = call.getString("type", "application/octet-stream");
        String name = call.getString("name", "jehre").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-");
        if (data.isEmpty()) {
            call.reject("empty");
            return;
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) toDownloads(name, type, bytes);
            else toAnotherApp(name, type, bytes);
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            getActivity().runOnUiThread(() -> say(getContext(), "Le fichier n’a pas pu être enregistré."));
            call.reject("not saved", e);
        }
    }

    private void toDownloads(String name, String type, byte[] bytes) throws IOException {
        ContentResolver files = getContext().getContentResolver();
        ContentValues about = new ContentValues();
        about.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        about.put(MediaStore.MediaColumns.MIME_TYPE, type.split(";")[0].trim());
        about.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri file = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about);
        if (file == null) throw new IOException("no file");
        try (OutputStream out = files.openOutputStream(file)) {
            if (out == null) throw new IOException("no stream");
            out.write(bytes);
        }
        getActivity().runOnUiThread(() -> say(getContext(), "Enregistré dans Téléchargements."));
    }

    /** Android 8 and 9: writing in the downloads needs a permission; she chooses where the file goes instead. */
    private void toAnotherApp(String name, String type, byte[] bytes) throws IOException {
        File file = new File(getContext().getCacheDir(), name);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent send = new Intent(Intent.ACTION_SEND)
            .setType(type.split(";")[0].trim())
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(Intent.createChooser(send, name));
    }
}
