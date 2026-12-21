package io.nomino.app

import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import io.nomino.app.data.*
import io.nomino.app.ui.*
import io.nomino.app.ui.theme.PeerAvatar
import kotlinx.coroutines.*
import org.json.JSONObject
import java.math.BigDecimal
import kotlin.math.*

private val ink = Color(0xff102521)
private val muted = Color(0xff546a64)
private val forest = Color(0xff16755d)
private val lime = Color(0xffc6fa79)
private val jade = Color(0xff51e7b5)
private val fog = Color(0xfff0f4f1)
private val red = Color(0xffd64048)
private val white = Color.White
private val curve = RoundedCornerShape(26.dp)
private val gradient = Brush.linearGradient(listOf(jade, lime, Color(0xffffedaa)))
private val ic = Icons.Rounded
private fun units(n: Long) = BigDecimal.valueOf(n,6).stripTrailingZeros().toPlainString()
private fun parse(text: String): Long? {
    if (!Regex("[0-9]{1,3}([.][0-9]{1,6})?").matches(text)) return null
    return text.toBigDecimal().movePointRight(6).longValueExact()
}

@Composable private fun Title(t: String, size: Int = 36, color: Color = ink) {
    Text(t, fontSize=size.sp, fontWeight=FontWeight.SemiBold, color=color,
        lineHeight=(size+5).sp, letterSpacing=(-size*.045).sp)
}
@Composable private fun Detail(t:String, color:Color=muted) {
    Text(t,fontSize=15.sp,lineHeight=21.sp,color=color)
}
@Composable private fun Action(t:String, icon:ImageVector?=null, bg:Color=ink, enabled:Boolean=true, click:()->Unit) {
    Button(click, Modifier.fillMaxWidth().heightIn(min=56.dp),enabled=enabled,
        colors=ButtonDefaults.buttonColors(containerColor=bg,contentColor=if(bg==ink || bg==red) white else ink)) {
        if(icon!=null) { Icon(icon,null); Spacer(Modifier.width(9.dp)) }
        Text(t,fontSize=16.sp,fontWeight=FontWeight.SemiBold)
    }
}
@Composable private fun Round(icon:ImageVector,label:String,bg:Color=fog,fg:Color=ink,d:Int=48,click:()->Unit) {
    IconButton(click, Modifier.size(d.dp).background(bg,CircleShape)) { Icon(icon,label,tint=fg) }
}
@Composable private fun Field(label:String,value:String,number:Boolean=false,secret:Boolean=false,update:(String)->Unit) {
    OutlinedTextField(value,update,Modifier.fillMaxWidth(),singleLine=true,shape=RoundedCornerShape(19.dp),
        label={Text(label)},keyboardOptions=KeyboardOptions(keyboardType=when {
            number -> KeyboardType.Decimal
            secret -> KeyboardType.Password
            else -> KeyboardType.Text
        }),visualTransformation=if(secret) PasswordVisualTransformation() else VisualTransformation.None)
}
@Composable private fun Item(t:String,sub:String,icon:ImageVector=ic.ChevronRight,photo:String?=null,
    avatar:Boolean=false,online:Boolean?=null,click:()->Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(21.dp)).background(fog)
        .clickable(interactionSource=remember{MutableInteractionSource()},indication=null,onClick=click)
        .padding(14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
        if(avatar) PeerAvatar(t,photo,44.dp,online)
        Column(Modifier.weight(1f)) {
            Text(t,color=ink,fontWeight=FontWeight.SemiBold,fontSize=16.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
            if(sub.isNotEmpty()) Text(sub,color=muted,fontSize=13.sp,lineHeight=19.sp)
        }
        Icon(icon,null,tint=forest)
    }
}
@Composable private fun Wave(color:Color, height:Int=120, moving:Boolean=true) {
    val phase = if(moving) rememberInfiniteTransition(label="Wave").animateFloat(
        0f,6.283185f,infiniteRepeatable(tween(3600,easing=LinearEasing)),label="Voice") else remember{mutableStateOf(0f)}
    Canvas(Modifier.fillMaxWidth().height(height.dp)) {
        val w=size.width/39
        for(i in 0..38) {
            val x=(i+.5f)*w
            val a=sin(i*.43f+phase.value)*.52f + cos(i*.71f-phase.value)*.48f
            val h=size.height*(.032f+.44f*abs(a)*sin(PI.toFloat()*i/38))
            drawLine(color,Offset(x,center.y-h),Offset(x,center.y+h),w*.54f,StrokeCap.Round)
        }
    }
}
@Composable private fun Brand() {
    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)) {
        Canvas(Modifier.size(39.dp).background(ink,RoundedCornerShape(13.dp))) {
            listOf(.22f,.49f,.32f,.58f,.27f).forEachIndexed { i,f ->
                val x=size.width*(.22f+.14f*i)
                drawLine(lime,Offset(x,center.y*(1-f)),Offset(x,center.y*(1+f)),size.width*.076f,StrokeCap.Round)
            }
        }
        Title("Nomino",25)
        Text("LAB",color=ink,fontSize=11.sp,fontWeight=FontWeight.Bold,letterSpacing=1.sp,
            modifier=Modifier.background(white.copy(.65f),CircleShape).padding(horizontal=10.dp,vertical=5.dp))
    }
}
@Composable private fun Balance(s:NominoUiState, held:Long?, open:()->Unit) {
    Box(Modifier.fillMaxWidth().clip(curve).background(gradient).clickable(onClick=open)) {
        Canvas(Modifier.matchParentSize()) {
            repeat(18) { i -> drawCircle(ink.copy(.09f),size.width*(.16f+i*.022f),
                Offset(size.width*1.09f,size.height*1.1f),style=Stroke(1.dp.toPx())) }
        }
        Column(Modifier.padding(22.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text("Arc Testnet balance",Modifier.weight(1f),color=ink,fontWeight=FontWeight.Medium)
                Icon(ic.NorthEast,"Open wallet",tint=ink)
            }
            Title((s.balanceUsdc?.let{units(Math.round(it*1000000))} ?: "—")+" USDC",32)
            Spacer(Modifier.height(8.dp))
            Text(held?.let{"Lab budget  ·  "+units(it)+" USDC"} ?: "Set a Lab budget",
                Modifier.background(white.copy(.65f),CircleShape).padding(horizontal=13.dp,vertical=8.dp),
                fontSize=13.sp,color=ink,fontWeight=FontWeight.Medium)
        }
    }
}
@Composable private fun Dock(tab:NominoTab,choose:(NominoTab)->Unit,dial:()->Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical=9.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),
        verticalAlignment=Alignment.CenterVertically) {
        Row(Modifier.weight(1f).background(ink,CircleShape).padding(7.dp),
            horizontalArrangement=Arrangement.SpaceEvenly) {
            listOf(ic.Home,ic.History,ic.AccountBalanceWallet,ic.People).forEachIndexed { index,icon ->
                val on=tab.ordinal==index
                val bg by animateColorAsState(if(on) lime else ink,label="Selection")
                Round(icon,listOf("Home","History","Wallet","People")[index],bg,if(on) ink else white) {
                    choose(NominoTab.entries[index])
                }
            }
        }
        Round(ic.Call,"New call",jade,ink,62,dial)
    }
}
@Composable private fun Live(activity:MainActivity,c:ActiveCallState) {
    val vm=activity.viewModel
    val active=c.phase=="active"
    val status=when {
        c.isIncomingRinging -> "Incoming call"
        active && !c.audioConnected -> "Reconnecting…"
        active -> formatDuration(c.seconds)
        c.phase=="ringing" -> "Ringing…"
        c.phase=="connecting" -> "Connecting…"
        else -> "Calling…"
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical=24.dp),
        horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(17.dp)) {
        Text(status,Modifier.background(white.copy(.1f),CircleShape).padding(horizontal=23.dp,vertical=10.dp),
            color=lime,fontSize=18.sp)
        Spacer(Modifier.height(16.dp))
        PeerAvatar(c.peerLabel,c.peerAvatarUrl,116.dp)
        Title(c.peerLabel,34,white)
        Detail(if(c.isFreeContact) "Free call" else "Lab simulation  ·  "+units(c.ratePerSecond*60)+" USDC/min",jade)
        if(!c.isFreeContact) Detail("Test limit  "+units(Math.round(c.budgetUsdc*1000000))+" USDC  ·  No transfer",white)
        Wave(if(c.muted) muted else jade,88,!c.muted && (!active || c.audioConnected))
        if(active && !c.isFreeContact) Detail("Simulated use  "+units(min(c.seconds*c.ratePerSecond,Math.round(c.budgetUsdc*1000000)))+" USDC",white)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly) {
            if(c.isIncomingRinging) {
                Round(ic.CallEnd,"Decline",red,white,72,vm::declineIncomingCall)
                Round(ic.Call,"Answer",jade,ink,72) { activity.ensureMicPermission { if(vm.state.value.activeCall?.callId==c.callId) vm.acceptIncomingCall() } }
            } else {
                Round(if(c.muted) ic.MicOff else ic.Mic,"Mute",if(c.muted) lime else white.copy(.14f),if(c.muted) ink else white,60,vm::toggleMute)
                Round(ic.CallEnd,"End call",red,white,70,vm::endCall)
                Round(ic.VolumeUp,"Speaker",if(c.speaker) lime else white.copy(.14f),if(c.speaker) ink else white,60,vm::toggleSpeaker)
            }
        }
    }
}

@Composable private fun Login(a:MainActivity,s:NominoUiState) {
    val vm=a.viewModel
    val saved=s.savedAccounts.firstOrNull { it.nominoId==s.selectedSavedAccountId } ?: s.savedAccounts.firstOrNull()
    val busy=s.signingIn || s.unlockingAccount
    var remove by remember { mutableStateOf(false) }
    fun unlock() {
        if(vm.state.value.selectedSavedAccountId!=s.selectedSavedAccountId || vm.state.value.step!=OnboardingStep.RETURNING_LOCK) return
        vm.unlockReturningAccount(a::openDirectGoogleCustomTab)
    }
    fun verify() {
        if(saved==null || !vm.usesBiometrics(saved.nominoId)) unlock()
        else if(a.canUseBiometrics()) a.promptBiometricAuth("Unlock Nomino Lab",saved.handleLabel,
            { unlock() },vm::setBiometricError)
        else a.openDirectGoogleCustomTab(saved.email)
    }
    Brand()
    Spacer(Modifier.height(16.dp))
    when(s.step) {
        OnboardingStep.WELCOME -> {
            Spacer(Modifier.height(32.dp))
            Title("Call by\nname.",74)
            Detail("A voice ID for every conversation.",ink)
            Spacer(Modifier.height(14.dp))
            Wave(ink,165)
            Spacer(Modifier.height(24.dp))
            Action("Get started",ic.ArrowForward,click=vm::proceedFromWelcome)
            Action("I have an account",bg=white.copy(.66f),click=vm::openSignInForAnotherAccount)
        }
        OnboardingStep.RETURNING_LOCK -> {
            Title("Welcome back.")
            s.savedAccounts.forEach { p ->
                Item(p.displayTitle,p.emailLabel,if(p==saved) ic.CheckCircle else ic.RadioButtonUnchecked,p.avatarUrl,true) {
                    if(!busy) vm.selectSavedAccount(p.nominoId)
                }
            }
            val bio=saved!=null && vm.usesBiometrics(saved.nominoId)
            Action(if(bio && s.biometricAvailable)"Unlock with biometrics" else "Continue",
                if(bio)ic.Fingerprint else ic.ArrowForward,enabled=!busy && saved!=null) { verify() }
            Action("Use another sign-in",bg=fog,enabled=!busy,click=vm::openSignInForAnotherAccount)
            if(saved!=null) TextButton({remove=true},enabled=!busy) { Text("Remove saved account") }
            if(remove && saved!=null) AlertDialog({remove=false},title={Text("Remove "+saved.handleLabel+" from this phone?")},
                confirmButton={TextButton({vm.removeSavedAccount(saved.nominoId);remove=false}){Text("Remove")}},
                dismissButton={TextButton({remove=false}){Text("Cancel")}})
        }
        OnboardingStep.SIGN_IN -> {
            Title("Your voice,\nyour identity.",44)
            Wave(forest)
            Detail("Sign in or create your Nomino account.")
            Action("Continue with Google",ic.AccountCircle,enabled=!busy,click=a::launchDirectGoogleSignIn)
            Action("Continue with email",ic.Email,fog,!busy){a.openAuth("email")}
            if(busy) TextButton(vm::cancelSigningIn){Text("Try again")}
            TextButton(vm::backToWelcome){Text("Back")}
        }
        OnboardingStep.CHOOSE_USERNAME -> {
            Title("Pick your name.")
            Detail("People can reach you with your handle or your voice ID.")
            PeerAvatar(s.usernameDraft,s.pendingAvatarDataUrl,88.dp)
            TextButton(a::launchPhotoPicker){Text("Choose photo")}
            Field("Username",s.usernameDraft,update=vm::onUsernameChange)
            Detail(s.usernameVerdict)
            Action("Continue",ic.ArrowForward,enabled=s.usernameAvailable,click=vm::continueFromUsername)
            TextButton(vm::signOut){Text("Sign out")}
        }
        OnboardingStep.WALLET_SETUP -> {
            Title("Your wallet.")
            Detail("Only the wallet verified during sign-in can be used here.")
            val smart=s.walletChoice==WalletSetupChoice.SMART_ACCOUNT
            Item("Smart account",shortAddress(s.account?.address),if(smart) ic.CheckCircle else ic.RadioButtonUnchecked){
                vm.onSeedImportChange("")
                vm.selectWalletChoice(WalletSetupChoice.SMART_ACCOUNT)
            }
            Item("Verify imported wallet","Local address check",if(!smart) ic.CheckCircle else ic.RadioButtonUnchecked) {
                vm.selectWalletChoice(WalletSetupChoice.IMPORT_SEED)
            }
            if(!smart) {
                Detail("Use test keys only. Never enter a funded wallet’s secret.",red)
                Field("Test recovery phrase or key",s.seedImportInput,secret=true,update=vm::onSeedImportChange)
                Detail(s.seedError ?: s.seedDerivedAddress.orEmpty())
            }
            Action("Set up my account",enabled=smart || !s.seedDerivedAddress.isNullOrEmpty(),click=vm::startProvisioningFromWalletStep)
            TextButton(vm::signOut){Text("Sign out")}
        }
        OnboardingStep.PROVISIONING -> {
            Title("Setting up.")
            Wave(forest)
            listOf("Save your handle","Find your voice ID","Check your wallet","Sync your profile").forEachIndexed { i,t ->
                Detail(if(i+1<s.provisioningStage)"✓   "+t else t,if(i<s.provisioningStage) forest else muted)
            }
            s.provisioningError?.let {
                Detail(it,red)
                Action("Try again",click=vm::retryProvisioning)
                TextButton(vm::signOut){Text("Start over")}
            }
        }
        OnboardingStep.ACCOUNT_READY -> {
            Title("You’re ready.")
            s.account?.let { Item(it.handleLabel,it.formattedId,ic.CheckCircle,it.avatarUrl,true) {} }
            Action(if(a.notificationsAllowed)"Notifications enabled" else "Enable notifications",ic.Notifications,fog,!a.notificationsAllowed,a::requestNotificationPermission)
            Action("Background access",ic.BatteryFull,fog,click=a::requestBackgroundPermission)
            Action("Go to Home",ic.ArrowForward,click=vm::finishOnboardingToDashboard)
        }
        else -> Unit
    }
    if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    (s.authError ?: s.biometricError)?.let { Detail(it,red) }
}

@Composable private fun Budget(held:Long?,busy:Boolean,set:(Long?)->Unit) {
    var input by remember(held) { mutableStateOf(held?.let(::units) ?: "0.1") }
    val value=parse(input)
    Title("Lab escrow",23)
    Detail("0.1–50 USDC per test call. This reusable limit simulates escrow. Your wallet stays untouched.")
    Field("Test budget in USDC",input,number=true){input=it}
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
        listOf("0.1","1","10","50").forEach { t ->
            TextButton({input=t},colors=ButtonDefaults.textButtonColors(containerColor=if(input==t) lime else fog)) {Text(t,color=ink)}
        }
    }
    val valid=value!=null && value in 100000L..50000000L
    if(!valid) Detail("Use up to six decimals between 0.1 and 50.",red)
    Action("Set test limit",ic.Lock,enabled=valid && !busy && value!=held) {set(value)}
    if(held!=null) Action("Release "+units(held)+" test USDC",ic.LockOpen,fog,!busy){set(null)}
}
@Composable private fun History(s:NominoUiState,full:Boolean,open:(String)->Unit) {
    var filter by remember { mutableStateOf("all") }
    var search by remember { mutableStateOf("") }
    if(full) {
        Title("Call history")
        Field("Find a name or ID",search) {search=it}
        Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            listOf("all","outgoing","incoming","missed").forEach { option ->
                TextButton({filter=option},colors=ButtonDefaults.textButtonColors(containerColor=if(filter==option) lime else fog)) {
                    Text(option.replaceFirstChar { it.uppercase() },color=ink)
                }
            }
        }
    }
    val rows=s.recents.filter { (filter=="all" || filter==it.kind) &&
        (it.peerLabel+" "+it.peer).contains(search.trim(),true) }.take(if(full)100 else 4)
    if(rows.isEmpty()) Detail(if(full) "No calls match this filter." else "Your recent conversations will appear here.")
    rows.forEach { r ->
        Item(r.peerLabel,(if(r.isCompleted)formatDuration(r.seconds) else "Missed")+"  ·  "+formatCallTimestamp(r.at)+(if(r.amountUsdc>0) "   "+r.amountUsdc+" USDC" else ""),
            when { !r.isCompleted -> ic.CallMissed; r.direction=="incoming" -> ic.CallReceived; else -> ic.CallMade },
            r.peerAvatarUrl,true) { open(r.peer) }
    }
}

@Composable fun LabApp(a:MainActivity,s:NominoUiState) {
    val vm=a.viewModel
    val snack=remember{SnackbarHostState()}
    val c=s.activeCall
    val live=c!=null && c.phase!="ended"
    val ready=!s.biometricLocked && !s.booting && s.step==OnboardingStep.DASHBOARD && s.account!=null
    val welcome=!s.booting && s.step==OnboardingStep.WELCOME
    SideEffect {
        a.window.insetsController?.setSystemBarsAppearance(if(live) 0 else 24,24)
    }
    LaunchedEffect(s.toast) { s.toast?.let { snack.showSnackbar(it); vm.clearToast() } }
    MaterialTheme(colorScheme=lightColorScheme(primary=forest,onSurface=ink,background=white,surface=white)) {
        Box(Modifier.fillMaxSize().background(if(welcome) gradient else SolidColor(if(live) Color(0xff0b211c) else white))
            .safeDrawingPadding().imePadding().padding(horizontal=20.dp)) {
            when {
                live && c!=null -> {
                    BackHandler { a.moveTaskToBack(true) }
                    Live(a,c)
                }
                s.booting -> Box(Modifier.align(Alignment.Center)){Brand()}
                !ready -> key(s.step) {
                    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical=24.dp),
                        verticalArrangement=Arrangement.spacedBy(14.dp)) { Login(a,s) }
                }
                else -> key(s.account!!.nominoId) { Dashboard(a,s,s.account) }
            }
            SnackbarHost(snack,Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable private fun Dashboard(a:MainActivity,s:NominoUiState,user:NominoAccount) {
    val vm=a.viewModel
    val clip=LocalClipboardManager.current
    val scope=rememberCoroutineScope()
    val prefs=a.getSharedPreferences("lab_ui",0)
    val id=user.nominoId
    var page by remember { mutableStateOf("") }
    var offer by remember { mutableStateOf(!vm.usesBiometrics(id) && !vm.bioOfferDismissed) }
    var receive by remember { mutableStateOf(false) }
    var held by remember { mutableStateOf<Long?>(null) }
    var busy by remember { mutableStateOf(false) }
    var synced by remember { mutableStateOf(false) }
    var policy by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var alias by remember { mutableStateOf(prefs.getString("pass_"+id,"").orEmpty()) }
    val ended=s.activeCall?.takeIf { it.phase=="ended" }
    fun copy(t:String) {
        clip.setText(AnnotatedString(t))
        status="Copied"
    }
    fun enable() {
        if(!a.canUseBiometrics()) {
            runCatching {a.startActivity(Intent(Settings.ACTION_BIOMETRIC_ENROLL))}
                .onFailure {status="Set up biometrics in Android settings."}
            return
        }
        a.promptBiometricAuth("Enable biometrics",user.handleLabel,{
            if(vm.state.value.account?.nominoId==id && vm.state.value.step==OnboardingStep.DASHBOARD) {
                vm.setBiometricEnabled(true)
                vm.bioOfferDismissed=true
                offer=false
            }
        },{status=it})
    }
    fun post(path:String,data:JSONObject,method:String="PUT",done:(JSONObject)->Unit) {
        if(busy) return
        busy=true
        scope.launch {
            try {
                val response=JSONObject(vm.api.requestJson("/web/"+path,method,data))
                if(vm.state.value.account?.nominoId==id) done(response)
            } catch(e:Exception) {status=e.message ?: "Could not connect."}
            finally {busy=false}
        }
    }
    fun save(value:Long?,accept:Boolean=receive) {
        post("lab",JSONObject().put("device",vm.deviceId).put("budget",value ?: JSONObject.NULL).put("receive",accept)) {
            held=it.optLong("budget").takeIf { it>0 }
            receive=it.getBoolean("receive")
            synced=true
            status="Lab settings saved."
        }
    }
    fun tab(next:NominoTab) {page="";vm.selectTab(next)}
    fun dial(target:String="") {
        vm.clearDialLookup()
        if(target.isNotEmpty()) vm.onDialQueryChange(target)
        page="dial"
    }
    fun back() {
        when {
            ended!=null -> {vm.dismissEndedCall();vm.refreshWorkspace();page=""}
            page!="" -> {page="";vm.clearDialLookup();vm.clearContactLookup()}
            else -> tab(NominoTab.HOME)
        }
    }
    BackHandler(ended!=null || page!="" || s.tab!=NominoTab.HOME) { back() }
    LaunchedEffect(id,s.tab,page) {
        if(!busy) runCatching {JSONObject(vm.api.requestJson("/web/lab?device="+vm.deviceId))}.onSuccess {
            if(!busy) {
                held=it.optLong("budget").takeIf { v->v>0 }
                receive=it.optBoolean("receive")
                synced=true
            }
        }
        if(page=="profile") runCatching { JSONObject(vm.api.requestJson("/web/account")).getString("incomingPolicy") }.onSuccess {policy=it}
    }
    if(offer && ended==null) {
        AlertDialog(onDismissRequest={offer=false;vm.bioOfferDismissed=true},icon={ Icon(ic.Fingerprint,null,tint=forest,modifier=Modifier.size(48.dp)) },
            title={Text("Use biometrics next time?")},text={Text("Unlock "+user.handleLabel+" on this phone with your face or fingerprint. You can change this in Profile.")},
            confirmButton={TextButton({enable()}){Text(if(s.biometricAvailable)"Enable" else "Set up in Android")}},
            dismissButton={TextButton({offer=false;vm.bioOfferDismissed=true}){Text("Not now")}})
    }
    if(confirm!="") AlertDialog({confirm=""},title={Text(confirm+"?")},confirmButton={
        TextButton({
            when(confirm) {
                "Sign out" -> vm.signOut()
                "Remove photo" -> vm.uploadProfilePhoto(null)
                "Disable biometrics" -> a.promptBiometricAuth("Disable biometrics",user.handleLabel,{vm.setBiometricEnabled(false)})
                "Block caller","Report call" -> if(ended!=null) post("feedback",JSONObject().put("callId",ended.callId)
                    .put("action",if(confirm=="Block caller") "block" else "report"),"POST"){status="Saved."}
            }
            confirm=""
        }){Text("Confirm")}
    },dismissButton={TextButton({confirm=""}){Text("Cancel")}})
    LaunchedEffect(status) { if(status.isNotEmpty()){android.widget.Toast.makeText(a,status,android.widget.Toast.LENGTH_LONG).show();status=""} }
    val route=if(ended!=null)"summary" else page.ifEmpty {s.tab.name}
    val showDock=ended==null && page==""
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(vertical=12.dp),verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            if(showDock) Brand() else Round(ic.ArrowBack,"Back",click=::back)
            Spacer(Modifier.weight(1f))
            if(showDock) {
                Round(ic.Refresh,"Refresh",click=vm::refreshWorkspace)
                PeerAvatar(user.displayTitle,user.avatarUrl,46.dp,modifier=Modifier.clickable(
                    interactionSource=remember{MutableInteractionSource()},indication=null){page="profile"})
            } else if(ended==null) Detail(user.handleLabel)
        }
        if(busy || s.refreshing) LinearProgressIndicator(Modifier.fillMaxWidth())
        key(route) {
            val appear=remember { MutableTransitionState(false).apply {targetState=true} }
            AnimatedVisibility(appear,Modifier.weight(1f),enter=fadeIn(tween(180))+slideInVertically(tween(210)){it/28}) {
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical=10.dp),
                    verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    when(route) {
                        "summary" -> if(ended!=null) {
                            Title("Call ended")
                            Item(ended.peerLabel,formatDuration(ended.seconds)+"  ·  "+(ended.reason ?: "ended").replace('_',' '),
                                ic.CallEnd,ended.peerAvatarUrl,true) {}
                            if(!ended.isFreeContact) Detail(if(ended.direction=="outgoing") "Caller test budget   "+units(Math.round(ended.budgetUsdc*1000000))+" USDC" else "Incoming simulation")
                            if(ended.isFreeContact) Detail("Free call") else {
                                val use=min(ended.seconds*ended.ratePerSecond,Math.round(ended.budgetUsdc*1000000))
                                Detail("Simulated use  ·  "+units(use)+" USDC. No transfer.")
                            }
                            Action("Call again",ic.Call){vm.dismissEndedCall();dial(ended.peer)}
                            Action("Done",bg=fog,click=::back)
                            Row {TextButton({confirm="Block caller"}){Text("Block caller")}; TextButton({confirm="Report call"}){Text("Report call")} }
                        }
                        "HOME" -> {
                            Detail(liveTimeGreeting()+",")
                            Title(user.displayTitle,34)
                            if(!user.rateConfirmed) Item("Confirm your rate","Required for calls",ic.Tune){page="profile"}
                            Balance(s,held){tab(NominoTab.WALLET)}
                            Item("Voice ID",user.formattedId,ic.ContentCopy){copy(id)}
                            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                                Title("Recent calls",23)
                                Spacer(Modifier.weight(1f))
                                TextButton({tab(NominoTab.CALLS)}){Text("View all")}
                            }
                            History(s,false,::dial)
                        }
                        "CALLS" -> History(s,true,::dial)
                        "WALLET" -> {
                            Title("Wallet")
                            Balance(s,held){vm.refreshBalance()}
                            Item(shortAddress(user.address),"Copy wallet address",ic.ContentCopy){user.address?.let(::copy)}
                            Action("Get test USDC",ic.NorthEast,fog){a.openCustomTab("https://faucet.circle.com")}
                            Budget(held,busy){save(it)}
                            Item(if(receive)"Lab calls allowed" else "Allow Lab calls","Receive free simulations from other Lab users on this phone.",
                                if(receive) ic.ToggleOn else ic.ToggleOff){save(held,!receive)}
                            if(!synced) Detail("Waiting for the Lab server. Reopen Wallet to retry.")
                            Title("Voice pass",23)
                            Item(user.handleLabel,user.formattedId+"  ·  "+user.ratePerMinLabel,ic.Share) {
                                a.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                                    type="text/plain";putExtra(Intent.EXTRA_TEXT,"Call me on Nomino  "+user.handleLabel+"  ·  "+id)
                                },"Share voice ID"))
                            }
                            var guest by remember {mutableStateOf("")}
                            if(alias=="") {
                                Field("Guest handle or ID",guest){guest=it}
                                Action("Issue a free 1-hour pass",ic.Schedule,fog,guest.length>=3 && !busy) {
                                    post("voice-pass",JSONObject().put("action","issue").put("target",guest).put("seconds",3600).put("free",true),"POST") {
                                        alias=it.getString("alias");prefs.edit().putString("pass_"+id,alias).apply()
                                    }
                                }
                            } else {
                                Item(alias,"Copy guest pass  ·  Valid for one hour from issue",ic.ContentCopy){copy(alias)}
                                TextButton({post("voice-pass",JSONObject().put("action","revoke").put("alias",alias),"POST") {
                                    alias="";prefs.edit().remove("pass_"+id).apply()
                                }}){Text("Revoke pass")}
                            }
                            ActivityChart(s.recents,held)
                            Title("Settlement activity",22)
                            val paid=s.recents.filter {it.amountUsdc>0}
                            if(paid.isEmpty()) Detail("No paid settlements. Lab simulations never move funds.")
                            paid.forEach { r -> Item(r.peerLabel,formatCallTimestamp(r.at)+"   "+r.amountUsdc+" USDC",ic.Receipt) { dial(r.peer) } }
                        }

                        "ACCOUNT" -> {
                            Title("People")
                            var search by remember {mutableStateOf("")}
                            var remove by remember {mutableStateOf<NominoContact?>(null)}
                            Action("Save a contact",ic.PersonAdd){vm.clearContactLookup();page="add"}
                            Field("Search contacts",search){ search=it }
                            Detail("People you save can call you for free.")
                            s.contacts.filter { (it.title+it.subtitle+it.nominoId).contains(search,true) }.forEach { p ->
                                Row(verticalAlignment=Alignment.CenterVertically) {
                                    Box(Modifier.weight(1f)) {Item(p.title,p.subtitle,ic.Call,p.avatarUrl,true,p.online){dial(p.nominoId)}}
                                    IconButton({remove=p}){Icon(ic.PersonRemove,"Remove "+p.title)}
                                }
                            }
                            remove?.let { p ->
                                AlertDialog({remove=null},title={Text("Remove "+p.title+"?")},confirmButton={
                                    TextButton({vm.removeContact(p.nominoId);remove=null}){Text("Remove")}
                                },dismissButton={TextButton({remove=null}){Text("Cancel")}})
                            }
                        }
                        "dial","add" -> {
                            val add=route=="add"
                            val text=if(add)s.contactLookupQuery else s.lookupQuery
                            val result=if(add)s.contactLookupResult else s.lookupResult
                            val loading=if(add)s.contactLookupLoading else s.lookupLoading
                            fun edit(t:String) {
                                if(add) vm.onContactLookupChange(t) else vm.onDialQueryChange(t)
                            }
                            Title(if(add)"New contact" else "New call")
                            Field("@handle or voice ID",text){edit(it.take(40))}
                            if(loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                            else if(result?.isSelf==true) Detail("This is your own account.")
                            else if(result?.exists==true) {
                                val rate=result.ratePerSecond.toLongOrNull() ?: 1L
                                val free=result.isContact
                                val target=result.nominoId ?: text.trim()
                                Item(result.title,if(free)"Free call" else units(rate*60)+" USDC/min",ic.CheckCircle,result.avatarUrl,true,result.online){}
                                if(add) {
                                    val saved=s.contacts.any { it.nominoId==target }
                                    Action(if(saved)"Already saved" else "Save contact",ic.PersonAdd,enabled=!saved) {vm.addContact(target);back()}
                                }
                                else {
                                    if(!free) {
                                        Detail("Lab simulation only. Ask the other person to allow Lab calls in Wallet. No USDC will move.")
                                        if((held ?: 0)<rate) Budget(held,busy){save(it)}
                                        else Item("Lab limit  ·  "+units(held ?: 0L)+" USDC","Change in Wallet",ic.Tune){tab(NominoTab.WALLET)}
                                    }
                                    if(!user.rateConfirmed) Action("Confirm your rate",ic.Tune){page="profile"}
                                    else Action(if(free)"Call for free" else "Start test call",ic.Call,jade,
                                        free || (synced && (held ?: 0)>=rate && !busy)) {
                                        val limit=held ?: 0L
                                        a.ensureMicPermission {
                                            val now=vm.state.value
                                            if(now.account?.nominoId==id && now.lookupQuery==text && now.step==OnboardingStep.DASHBOARD)
                                                vm.startCall(target,result.title,result.avatarUrl,limit/1000000.0,free,rate)
                                        }
                                    }
                                }
                            } else if(text.length>=3) Detail("No available match.")
                            if(!add) {
                                listOf("123","456","789","@0⌫").forEach { line ->
                                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
                                        line.forEach { digit ->
                                            TextButton({edit(if(digit=='⌫')text.dropLast(1) else (text+digit).take(40))},
                                                Modifier.weight(1f).height(54.dp),colors=ButtonDefaults.textButtonColors(containerColor=fog)) {
                                                Text(digit.toString(),fontSize=24.sp,color=ink)
                                            }
                                        }
                                    }
                                }
                                if(s.contacts.isNotEmpty()) Title("Saved contacts",21)
                                s.contacts.forEach {p->Item(p.title,p.subtitle,ic.Call,p.avatarUrl,true,p.online){edit(p.nominoId)}}
                            }
                        }
                        "profile" -> {
                            Title("Profile")
                            Row(horizontalArrangement=Arrangement.spacedBy(14.dp),verticalAlignment=Alignment.CenterVertically) {
                                PeerAvatar(user.displayTitle,user.avatarUrl,76.dp)
                                Column { Detail(user.handleLabel);TextButton(a::launchPhotoPicker){Text("Change photo")} }
                            }
                            if(user.avatarUrl!=null) TextButton({confirm="Remove photo"}){Text("Remove photo")}
                            user.email?.let { Detail(it) }
                            Item("Voice ID",user.formattedId,ic.ContentCopy){copy(id)}
                            var name by remember { mutableStateOf(user.displayName.orEmpty()) }
                            var rate by remember { mutableStateOf(units((user.ratePerSecond?.toLongOrNull() ?: 1L)*60)) }
                            Field("Display name",name){name=it.take(60)}
                            Field("USDC per minute",rate,number=true){rate=it}
                            val perSecond=parse(rate)?.let{(it+30)/60} ?: 0
                            val valid=(parse(rate) ?: 0L) in 60L..60000000L
                            Detail(if(valid)"Effective rate  ·  "+units(perSecond)+" USDC/sec" else "Choose a rate from 0.00006 to 60 USDC/min.")
                            Action("Save and confirm rate",ic.Check,enabled=valid){vm.saveProfile(name,perSecond.toString())}
                            Title("Incoming calls",22)
                            listOf("everyone","contacts","nobody").forEach { choice ->
                                Item(choice.replaceFirstChar {it.uppercase()},if(choice==policy)"Selected" else "",if(choice==policy) ic.CheckCircle else ic.RadioButtonUnchecked) {
                                    post("incoming",JSONObject().put("policy",choice)){policy=choice}
                                }
                            }
                            Title("On this phone",22)
                            Item("Biometrics",if(s.biometricEnabled)"Enabled" else "Use face or fingerprint",ic.Fingerprint){
                                if(s.biometricEnabled) confirm="Disable biometrics" else enable()
                            }
                            Item("Notifications",if(a.notificationsAllowed)"Allowed" else "Request permission",ic.Notifications){
                                if(a.notificationsAllowed) a.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,a.packageName))
                                else a.requestNotificationPermission()
                            }
                            Item("Background calling",if(a.backgroundAllowed)"Battery access granted" else "Manage battery access",ic.BatteryFull,click=a::requestBackgroundPermission)
                            Detail("For this test build, keep Lab open to receive calls.")
                            Action("Replay onboarding",ic.Replay,fog,click=vm::replayOnboarding)
                            Action("Sign out",ic.Logout,fog){confirm="Sign out"}
                        }
                    }
                }
            }
        }
        if(showDock) Dock(s.tab,::tab){dial()}
    }
}

@Composable private fun ActivityChart(recents:List<NominoRecent>,held:Long?) {
    val today=java.time.LocalDate.now()
    val week=remember(recents,today) {
        (6 downTo 0).map { day ->
            val date=today.minusDays(day.toLong())
            date to recents.count { r -> runCatching { java.time.Instant.parse(r.at)
                .atZone(java.time.ZoneId.systemDefault()).toLocalDate()==date }.getOrDefault(false) }
        }
    }
    val high=week.maxOf { it.second }.coerceAtLeast(1)
    val total=recents.sumOf {it.seconds}
    Column(Modifier.fillMaxWidth().background(ink,curve).padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        Detail("Calls this week",jade)
        Title(week.sumOf { it.second }.toString(),32,white)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.Bottom) {
            week.forEach { (date,count) ->
                Column(horizontalAlignment=Alignment.CenterHorizontally) {
                    Text(count.toString(),fontSize=12.sp,color=white)
                    val h by animateDpAsState((4+62*count/high).dp,label="Daily calls")
                    Box(Modifier.width(16.dp).height(h).background(if(date==today)lime else jade,CircleShape))
                    Text(date.dayOfWeek.name.take(2),color=white,fontSize=11.sp)
                }
            }
        }
        Detail("Recent talk time   "+formatDuration(total),white)
        Detail("Free   "+recents.count{ it.isCompleted && it.amountUsdc==0.0 }+
            "     Paid   "+recents.count{it.amountUsdc>0},white)
        held?.let {Detail("Lab limit   "+units(it)+" USDC",lime)}
    }
}
