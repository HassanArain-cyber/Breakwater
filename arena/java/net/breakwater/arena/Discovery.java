package net.breakwater.arena;

import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Short, versioned LAN exchanges. Only a room owner listens on this port. */
final class Discovery implements AutoCloseable {
    static final int PORT = 31985;
    static final String PREFIX = "BW2";
    interface Hint { Collection<InetAddress> gateways(); }
    interface Answer { String describe(String nonce, String proof); }
    private final DatagramSocket listener;
    private final Answer answer;

    Discovery(Answer answer) throws IOException {
        this.answer = answer;
        listener = new DatagramSocket(PORT);
        Thread worker = new Thread(this::listen, "Breakwater room discovery");
        worker.setDaemon(true);
        worker.start();
    }

    private void listen() {
        while (!listener.isClosed()) {
            try {
                DatagramPacket packet = read(listener);
                String[] fields = string(packet).split(" ");
                if (fields.length != 3 || !PREFIX.equals(fields[0]) || !fields[1].matches("[0-9a-f]{32}")) continue;
                String data = answer.describe(fields[1], fields[2]);
                if (data != null) send(listener, packet.getAddress(), packet.getPort(), PREFIX+" "+fields[1]+" "+data);
            } catch (IOException ignored) { if (listener.isClosed()) return; }
        }
    }
    static String proof(String pin, String nonce) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(pin.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(nonce.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException impossible) { throw new IllegalStateException(impossible); }
    }

    static String find(String pin, Hint hint) throws IOException {
        Set<InetAddress> targets = new LinkedHashSet<>(hint.gateways());
        try { for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!ni.isUp() || ni.isLoopback()) continue;
            for (InterfaceAddress a : ni.getInterfaceAddresses())
                if (a.getBroadcast() != null) targets.add(a.getBroadcast());
        }
        } catch (SocketException ignored) { /* Gateway unicast still works when interfaces are restricted. */ }
        targets.add(InetAddress.getByName("255.255.255.255"));
        String nonce = UUID.randomUUID().toString().replace("-", "");
        String query = PREFIX+" "+nonce+" "+(pin.isEmpty() ? "-" : proof(pin,nonce));
        Map<String,String> rooms = new LinkedHashMap<>();
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setBroadcast(true);
            for(int attempt=0; attempt<3; attempt++){
                for(InetAddress dest:targets)try{send(socket,dest,PORT,query);}catch(IOException ignored){}
                long until=System.nanoTime()+320000000L;
                while(System.nanoTime()<until){
                    socket.setSoTimeout((int)Math.max(1,(until-System.nanoTime())/1000000));
                    try{
                        DatagramPacket packet=read(socket);
                        if(packet.getPort()!=PORT || !(packet.getAddress() instanceof Inet4Address))continue;
                        String[] f=string(packet).split(" ");
                        if(f.length!=7 || !PREFIX.equals(f[0]) || !nonce.equals(f[1]) ||
                            !f[2].matches("[a-f0-9]{12}") || !f[3].matches("[246]") || !f[4].matches("[1-6]") ||
                            !f[5].matches("[A-Za-z0-9_-]{1,88}") || !f[6].matches("-|[a-f0-9-]{36}"))continue;
                        rooms.put(f[2],packet.getAddress().getHostAddress()+" "+f[3]+" "+f[4]+" "+f[5]+" "+f[6]);
                        if(!pin.isEmpty())return rooms.get(f[2]);
                    }catch(SocketTimeoutException done){break;}
                }
            }
        }
        return String.join("\n",rooms.values());
    }
    private static DatagramPacket read(DatagramSocket socket) throws IOException{
        DatagramPacket p=new DatagramPacket(new byte[256],256);socket.receive(p);return p;
    }
    private static String string(DatagramPacket p){return new String(p.getData(),p.getOffset(),p.getLength(),StandardCharsets.UTF_8);}
    private static void send(DatagramSocket socket, InetAddress ip, int port, String s) throws IOException{
        byte[] bytes=s.getBytes(StandardCharsets.UTF_8);socket.send(new DatagramPacket(bytes,bytes.length,ip,port));
    }
    @Override public void close(){listener.close();}
}
