package net.breakwater.arena;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import android.widget.TextView;
public final class Main extends Activity {
    Hub hub; WebView web; Gyro gyro;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(5894);
        try{
            hub=new Hub(path->getAssets().open(path),this::wifiGateways);hub.start();
            web=new WebView(this);web.setBackgroundColor(0xff111a1d);
            web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
            web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
            web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView view,String url){return true;}});
            web.addJavascriptInterface(new Object(){
                @JavascriptInterface public void target(int fps){
                    int rate=fps==60?60:90;
                    runOnUiThread(()->{
                        Display display=getWindowManager().getDefaultDisplay();
                        Display.Mode current=display.getMode(),best=null;
                        for(Display.Mode mode:display.getSupportedModes()){
                            if(mode.getPhysicalWidth()!=current.getPhysicalWidth()||mode.getPhysicalHeight()!=current.getPhysicalHeight())continue;
                            if(mode.getRefreshRate()+0.5f>=rate && (best==null||best.getRefreshRate()>mode.getRefreshRate()))best=mode;
                        }
                        WindowManager.LayoutParams params=getWindow().getAttributes();
                        params.preferredDisplayModeId=best==null?0:best.getModeId();
                        params.preferredRefreshRate=rate;getWindow().setAttributes(params);
                        if(android.os.Build.VERSION.SDK_INT>=35)web.setRequestedFrameRate(rate);
                    });
                }
            },"ArenaDisplay");
            gyro=new Gyro(this);web.addJavascriptInterface(gyro,"ArenaGyro");
            web.setWebChromeClient(new WebChromeClient());setContentView(web);
            web.loadUrl("http://127.0.0.1:"+hub.port()+"/#app="+hub.key);
        }catch(Exception e){TextView t=new TextView(this);t.setText("Could not open Breakwater. Close the app and try again.");setContentView(t);}
    }
    private java.util.Collection<java.net.InetAddress> wifiGateways(){
        java.util.List<java.net.InetAddress> ips=new java.util.ArrayList<>();
        android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
        for(android.net.Network net:cm.getAllNetworks()){
            android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(net);
            if(caps==null||!caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI))continue;
            android.net.LinkProperties links=cm.getLinkProperties(net);
            if(links!=null)for(android.net.RouteInfo route:links.getRoutes())
                if(route.isDefaultRoute()&&route.getGateway() instanceof java.net.Inet4Address)ips.add(route.getGateway());
        }
        return ips;
    }
    @Override public void onWindowFocusChanged(boolean focused){super.onWindowFocusChanged(focused);if(focused)getWindow().getDecorView().setSystemUiVisibility(5894);}
    @Override public void onBackPressed(){if(web!=null)web.evaluateJavascript("window.backAction ? window.backAction() : null",null);}
    @Override public void onResume(){super.onResume();if(gyro!=null)gyro.foreground(true);}
    @Override public void onPause(){if(gyro!=null)gyro.foreground(false);super.onPause();}
    @Override public void onDestroy(){if(web!=null)web.destroy();if(hub!=null)hub.close();super.onDestroy();}
}
