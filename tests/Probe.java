package net.breakwater.arena;
import java.net.InetAddress;
import java.util.Collections;
import java.nio.file.*;
public class Probe{public static void main(String[] a)throws Exception{
 Path root=Paths.get("arena/assets");Hub h=new Hub(path->Files.newInputStream(root.resolve(path)),()->Collections.singletonList(InetAddress.getLoopbackAddress()));h.start();
 System.out.println("http://127.0.0.1:"+h.port()+"/#app="+h.key);System.out.flush();
 Runtime.getRuntime().addShutdownHook(new Thread(h::close));Thread.currentThread().join();}}
