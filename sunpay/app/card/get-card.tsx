import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
export default function GetCardScreen(){
 const router=useRouter(); const {colors}=useTheme();
 return <View style={[s.root,{backgroundColor:colors.bg}]}>
  <View style={s.header}><TouchableOpacity onPress={()=>router.back()} style={[s.back,{backgroundColor:colors.card}]}><Icon name="chevron-left" size={20} color={colors.text}/></TouchableOpacity><Text style={[s.head,{color:colors.text}]}>Get your SunPay Card</Text><View style={{width:42}}/></View>
  <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
   <View style={s.card}><Text style={s.brand}>SUNPAY</Text><Text style={s.dots}>••••  ••••  ••••  ••••</Text><Text style={s.cardName}>YOUR NAME</Text></View>
   <Text style={[s.title,{color:colors.text}]}>Your physical SunPay Card is free.</Text>
   <Text style={[s.body,{color:colors.text2}]}>To receive your physical card, visit your nearest SunPay outlet.</Text>
   <View style={[s.info,{backgroundColor:colors.card}]}><Text style={[s.infoTitle,{color:colors.text}]}>What happens next?</Text>{[['01','Find a SunPay outlet'],['02','Visit the outlet'],['03','Receive your physical card'],['04','Start paying at approved SunPay spots']].map(([n,t])=><View style={s.step} key={n}><Text style={s.num}>{n}</Text><Text style={[s.stepText,{color:colors.text}]}>{t}</Text></View>)}</View>
   <View style={[s.note,{backgroundColor:Colors.goldDim}]}><Icon name="info" size={17} color={Colors.gold}/><Text style={[s.noteText,{color:colors.text2}]}>Outlet availability is not connected to SunPay yet, so we won't show a made-up location or availability.</Text></View>
  </ScrollView>
 </View>
}
const s=StyleSheet.create({root:{flex:1},header:{paddingTop:58,paddingHorizontal:20,paddingBottom:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},back:{width:42,height:42,borderRadius:14,alignItems:'center',justifyContent:'center'},head:{fontFamily:Fonts.lexend.extraBold,fontSize:16},content:{padding:20,paddingBottom:40},card:{height:190,borderRadius:26,backgroundColor:'#16110B',padding:25,justifyContent:'space-between',marginBottom:24},brand:{fontFamily:Fonts.lexend.extraBold,color:Colors.gold,fontSize:17,letterSpacing:2},dots:{fontFamily:Fonts.lexend.bold,color:'#fff',fontSize:18,letterSpacing:1},cardName:{fontFamily:Fonts.lexend.bold,color:'#fff',fontSize:12,letterSpacing:1},title:{fontFamily:Fonts.lexend.extraBold,fontSize:25,lineHeight:32,letterSpacing:-.5},body:{fontFamily:Fonts.lexend.regular,fontSize:14,lineHeight:21,marginTop:10},info:{borderRadius:24,padding:20,marginTop:22},infoTitle:{fontFamily:Fonts.lexend.extraBold,fontSize:16,marginBottom:8},step:{flexDirection:'row',paddingVertical:14,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'rgba(127,127,127,.15)'},num:{fontFamily:Fonts.lexend.extraBold,color:Colors.gold,fontSize:12,width:38},stepText:{fontFamily:Fonts.lexend.bold,fontSize:13,flex:1,lineHeight:20},note:{borderRadius:18,padding:15,marginTop:14,flexDirection:'row',gap:10,alignItems:'flex-start'},noteText:{fontFamily:Fonts.lexend.regular,fontSize:12,lineHeight:18,flex:1}});
