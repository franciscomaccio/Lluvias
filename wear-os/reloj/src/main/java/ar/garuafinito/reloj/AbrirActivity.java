package ar.garuafinito.reloj;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

import androidx.wear.remote.interactions.RemoteActivityHelper;

import java.util.concurrent.Executors;

/** Abre Chaparrón en el celular (el reloj no tiene navegador) y se cierra. */
public class AbrirActivity extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse(Datos.WEB))
                .addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            new RemoteActivityHelper(this, Executors.newSingleThreadExecutor())
                    .startRemoteActivity(web, null);
            Toast.makeText(this, "Abriendo Chaparrón en el celular", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "No pude abrirlo en el celular", Toast.LENGTH_SHORT).show();
        }
        finish();
    }
}
