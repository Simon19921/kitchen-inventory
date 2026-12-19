package app.kitcheninventory.android;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.regex.Pattern;

/**
 * Hands the camera app a place for one photo, and the web app that photo, without any library.
 * Photos stay in the app's private cache and are deleted when the app starts or is closed: no
 * photo is kept (Spec: no photos are ever stored).
 */
public final class PhotoProvider extends ContentProvider {
    private static final Pattern NAME = Pattern.compile("shot-\\d+\\.jpg");

    static Uri newShot(Context context) {
        String name = "shot-" + System.currentTimeMillis() + ".jpg";
        return new Uri.Builder().scheme("content").authority(context.getPackageName() + ".photos").appendPath(name).build();
    }

    static void clear(Context context) {
        File[] files = folder(context).listFiles();
        if (files == null) return;
        for (File f : files) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    private static File folder(Context context) {
        File dir = new File(context.getCacheDir(), "shots");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    private File file(Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        // Only names this class made: nothing else in the app can be reached.
        if (name == null || uri.getPathSegments().size() != 1 || !NAME.matcher(name).matches()) throw new FileNotFoundException();
        return new File(folder(getContext()), name);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.parseMode(mode));
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f;
        try {
            f = file(uri);
        } catch (FileNotFoundException e) {
            return null;
        }
        MatrixCursor cursor = new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        cursor.addRow(new Object[] {f.getName(), f.length()});
        return cursor;
    }

    @Override
    public String getType(Uri uri) {
        return "image/jpeg";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
