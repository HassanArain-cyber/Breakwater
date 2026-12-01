package net.breakwater.arena;

import android.app.Activity;
import android.hardware.*;
import android.view.Surface;
import android.webkit.JavascriptInterface;

/** Integrate sensor samples on the UI thread, consume once per rendered frame. */
public final class Gyro implements SensorEventListener {
    private final Activity activity;
    private final SensorManager manager;
    private final Sensor sensor;
    private boolean wanted, foreground, running;
    private long last;
    private float yaw, pitch;
    Gyro(Activity activity){
        this.activity=activity;
        manager=(SensorManager)activity.getSystemService(Activity.SENSOR_SERVICE);
        sensor=manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
    }
    @JavascriptInterface public boolean available(){return sensor!=null;}
    @JavascriptInterface public void enable(boolean value){
        activity.runOnUiThread(()->{wanted=value;refresh();});
    }
    void foreground(boolean value){foreground=value;refresh();}
    private synchronized void refresh(){
        boolean on=wanted && foreground && sensor!=null;
        if(on==running)return;
        last=0;yaw=pitch=0;
        if(on)running=manager.registerListener(this,sensor,SensorManager.SENSOR_DELAY_GAME);
        else{manager.unregisterListener(this);running=false;}
    }
    public synchronized void onSensorChanged(SensorEvent e){
        long previous=last;last=e.timestamp;
        if(!running || previous==0)return;
        float dt=(last-previous)*1e-9f;
        if(dt<=0 || dt>.12f)return;
        int rotation=activity.getWindowManager().getDefaultDisplay().getRotation();
        float x=e.values[0],y=e.values[1];
        if(rotation==Surface.ROTATION_90){yaw-=x*dt;pitch+=y*dt;}
        else if(rotation==Surface.ROTATION_270){yaw+=x*dt;pitch-=y*dt;}
        else {float sign=rotation==Surface.ROTATION_180?-1:1;yaw+=sign*y*dt;pitch+=sign*x*dt;}
    }
    @JavascriptInterface public synchronized String consume(){
        String result=yaw+","+pitch;yaw=pitch=0;return result;
    }
    public void onAccuracyChanged(Sensor sensor,int accuracy){}
}
