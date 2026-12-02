package net.breakwater.arena;
import fi.iki.elonen.NanoHTTPD;
import fi.iki.elonen.NanoWSD;
import java.io.*;
import java.net.*;
import java.security.SecureRandom;
import java.util.*;
import static fi.iki.elonen.NanoHTTPD.Response.Status.*;

public final class Hub {
    public interface Assets { InputStream open(String path) throws IOException; }
    private final Assets assets;
    public final String key = UUID.randomUUID().toString();
    private Local local;
    private Room room;
    private Discovery beacon;
    private final Discovery.Hint hint;
    public Hub(Assets assets) { this(assets,Collections::emptyList); }
    Hub(Assets assets, Discovery.Hint hint){this.assets=assets;this.hint=hint;local=new Local(31983);}
    public void start() throws IOException { try{local.start(15000,false);}catch(IOException busy){local=new Local(0);local.start(15000,false);} }
    public int port() { return local.getListeningPort(); }
    public synchronized void close(){ stopRoom();local.stop(); }
    private synchronized void stopRoom(){ if(beacon!=null){beacon.close();beacon=null;} if(room!=null){room.stop();room=null;} }
    static NanoHTTPD.Response message(NanoHTTPD.Response.Status status,String s){
        return NanoHTTPD.newFixedLengthResponse(status,"text/plain; charset=utf-8",s);
    }
    NanoHTTPD.Response file(String path) {
        if(path.equals("/"))path="/index.html";
        if(!path.matches("/(?:vendor/)?[a-zA-Z0-9_.-]+")||path.contains(".."))return message(NOT_FOUND,"Missing file");
        String type=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".html")?"text/html; charset=utf-8":path.endsWith(".jpg")?"image/jpeg":path.endsWith(".png")?"image/png":"application/octet-stream";
        try{return NanoHTTPD.newChunkedResponse(OK,type,assets.open(path.substring(1)));}
        catch(IOException e){return message(NOT_FOUND,"Missing file");}
    }
    private final class Local extends NanoHTTPD {
        Local(int port){ super("127.0.0.1",port); }
        public Response serve(IHTTPSession s){
            if(s.getUri().equals("/host")||s.getUri().equals("/stop")||s.getUri().equals("/discover")){
                if(s.getMethod()!=Method.POST||!key.equals(s.getHeaders().get("x-room-key")))return message(FORBIDDEN,"Host access required");
                if(s.getUri().equals("/discover")){
                    String code=s.getParms().get("code");
                    if(code==null)code="";
                    if(!code.isEmpty()&&!code.matches("[0-9]{6}"))return message(BAD_REQUEST,"Enter six digits.");
                    try{return message(OK,Discovery.find(code,hint));}
                    catch(IOException e){return message(INTERNAL_ERROR,"Connect to the same hotspot and try again.");}
                }
                synchronized(Hub.this){
                    if(s.getUri().equals("/stop")){stopRoom();return message(OK,"Closed");}
                    stopRoom();
                    int seats="1".equals(s.getParms().get("size"))?2:"2".equals(s.getParms().get("size"))?4:6;
                    try{Room next=new Room(seats,s.getParms().get("name"),"1".equals(s.getParms().get("quick")));
                        next.start(15000,false);room=next;beacon=new Discovery(next::describe);
                        return message(OK,next.pin+"\n"+next.master+"\n"+browserUrls());
                    }catch(IOException e){stopRoom();return message(INTERNAL_ERROR,"Room could not open. Close the previous room and try again.");}
                }
            }return file(s.getUri());
        }
    }
    private String browserUrls(){
        List<String> urls=new ArrayList<>();
        try{
            for(NetworkInterface ni:Collections.list(NetworkInterface.getNetworkInterfaces())){
                if(!ni.isUp()||ni.isLoopback())continue;
                for(InetAddress ip:Collections.list(ni.getInetAddresses()))
                    if(ip instanceof Inet4Address && ip.isSiteLocalAddress())
                        urls.add("http://"+ip.getHostAddress()+":31984/");
            }
        }catch(SocketException ignored){}
        return String.join(" ",urls);
    }
    final class Room extends NanoWSD {
        final String pin=String.valueOf(100000+new SecureRandom().nextInt(900000)),master=UUID.randomUUID().toString();
        final Map<Integer,Peer> peers=new LinkedHashMap<>();
        Peer owner;int next=1,cap;
        final String title, quickKey, roomId=UUID.randomUUID().toString().replace("-","").substring(0,12);
        Room(int cap,String name,boolean quick){
            super(31984);this.cap=cap;
            String n=name==null||name.trim().isEmpty()?"Player":name.trim();n=n.substring(0,Math.min(16,n.length()));
            title=Base64.getUrlEncoder().withoutPadding().encodeToString(n.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            quickKey=quick?UUID.randomUUID().toString():null;
        }
        synchronized String describe(String nonce,String proof){
            if(owner==null)return null;
            boolean browse="-".equals(proof);
            if(!browse&&!Discovery.proof(pin,nonce).equals(proof))return null;
            if(browse&&quickKey==null)return null;
            return roomId+" "+cap+" "+peers.size()+" "+title+" "+(browse?quickKey:"-");
        }
        protected Response serveHttp(IHTTPSession s){return s.getMethod()==NanoHTTPD.Method.GET ? file(s.getUri()) : message(FORBIDDEN,"Room guests can only load game files.");}
        protected WebSocket openWebSocket(IHTTPSession s){return new Peer(s);}
        final class Peer extends WebSocket{
            int id=-1;
            Peer(IHTTPSession s){super(s);}
            void emit(String msg){try{send(msg);}catch(IOException ignored){}}
            void reject(String why){emit("! "+why);try{close(WebSocketFrame.CloseCode.PolicyViolation,why,false);}catch(IOException ignored){}}
            protected void onOpen(){}
            protected void onException(IOException e){}
            protected void onPong(WebSocketFrame f){}
            protected void onClose(WebSocketFrame.CloseCode c,String r,boolean remote){
                synchronized(Room.this){if(id<0)return;peers.remove(id);
                    if(this==owner){owner=null;for(Peer p:new ArrayList<>(peers.values()))p.reject("Host left the room");}
                    else if(owner!=null)owner.emit("- "+id);
                }
            }
            protected void onMessage(WebSocketFrame f){
                if(f.getBinaryPayload().length>24000){reject("Message too large");return;}
                String m=f.getTextPayload();if(m==null)return;
                synchronized(Room.this){
                    if(id<0){
                        if(m.equals("HOST "+master)&&owner==null){id=0;owner=this;}
                        else if((m.equals("JOIN "+pin)||(quickKey!=null&&m.equals("JOIN "+quickKey)))&&owner!=null&&peers.size()<cap){id=next++;}
                        else{reject(owner==null?"Host is unavailable":peers.size()>=cap?"Room is full":"Incorrect room code");return;}
                        peers.put(id,this);emit("= "+id);return;
                    }
                    if(this!=owner){if(m.length()<=768 && owner!=null)owner.emit(id+" "+m);return;}
                    int split=m.indexOf(' ');if(split<1)return;
                    String dest=m.substring(0,split),body=m.substring(split+1);
                    if(dest.equals("*")){for(Peer p:peers.values())if(p!=this)p.emit(body);}
                    else try{Peer p=peers.get(Integer.parseInt(dest));if(p!=null&&p!=this)p.emit(body);}catch(NumberFormatException ignored){}
                }
            }
        }
    }
}
